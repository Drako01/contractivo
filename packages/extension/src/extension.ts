import { importEvidenceFile } from '../../adapters/src/evidence-validation.ts';
import { evidenceFilename, evidenceFormats, renderEvidence } from '../../adapters/src/run-evidence.ts';
import { exportEvidenceFile } from '../../adapters/src/evidence-file.ts';
import { assertionHeaders, headerOperators, MAX_HEADER_EXPECTATIONS, validHeaderExpectation } from '../../core/src/manual-header-assertion.ts';
import type { HeaderExpectation, ManualHeaderAssertion } from '../../core/src/manual-header-assertion.ts';
import { isStatusExpectation } from '../../core/src/manual-status-assertion.ts';
import type { ManualStatusAssertion } from '../../core/src/manual-status-assertion.ts';
import { executeDeclaredAssertions } from '../../adapters/src/http-assertions.ts';
import type { StatusAssertion } from '../../core/src/http-assertions.ts';
import type { BodyAssertion } from '../../core/src/body-assertion.ts';
import type { SchemaAssertion } from '../../core/src/schema-assertion.ts';
import type { ManualBodyAssertion } from '../../core/src/manual-body-assertion.ts';
import type { HeaderAssertion } from '../../core/src/header-assertion.ts';
import type { MediaAssertion } from '../../core/src/media-assertion.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import type { RequestPreview } from '../../core/src/request-preview.ts';
import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { prepareScenario, runScenarioCommand, scenarioSelectionInput } from '../../application/src/scenario-runner.ts';
import { importScenarioEvidence, parseScenarioEvidence, renderScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import type { ScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import { exportScenarioEvidenceFile } from '../../adapters/src/evidence-file.ts';
import { summarizeScenario } from './scenario-panel.ts';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';
import { changeManualOperation, manualInventory } from '../../adapters/src/manual-inventory.ts';
import { availableRequestPreviews, boundRequestPreview, editBoundRequestPreview, parameterizedChoices, validDeclaredJsonBody } from '../../adapters/src/request-preview.ts';
import type { ParameterizedChoice } from '../../adapters/src/request-preview.ts';
import { validDeclaredParameterValue } from '../../adapters/src/parameter-validation.ts';
import { bindingName, normalizeBindings, serializeRequestHeaders } from '../../core/src/request-bindings.ts';
import type { RequestBinding } from '../../core/src/request-bindings.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { HTTP_METHODS } from '../../core/src/contracts.ts';
import type { Inventory } from '../../adapters/src/openapi-json.ts';
import { pointerTokens, pointerOperators, needsPointerOperand, validPointerOperand } from '../../core/src/pointer-assertion.ts';
import type { PointerAssertion, PointerExpectation } from '../../core/src/pointer-assertion.ts';
import { isDisposableMutation, MAX_POINTER_EXPECTATIONS, requestPointerExpectations, validRequestPointerExpectations } from '../../core/src/request-preview.ts';
import { bodyExpectationLabel, pointerExpectationLabel, pointerExpectationsLabel, headerExpectationsLabel, labelsFor } from './labels.ts';
import { classifyImportFailure } from './import-failure.ts';
import type { ImportFailure } from './import-failure.ts';
import { panelAction, renderPanel } from './panel-html.ts';
import { ProjectSessions } from './project-sessions.ts';
import { readProfiles,changeProfiles } from '../../application/src/environment-profiles.ts';
import { validAlias } from '../../core/src/test-identity.ts';
import { isAdvancedAction } from './advanced-panel.ts';
import { runAdvancedAction } from './advanced-workspace.ts';
import { inventoryPage } from './inventory-page.ts';

function localFolders(): readonly vscode.WorkspaceFolder[] {
  if (vscode.env.remoteName) return [];
  return (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === 'file');
}

class ControlCenter implements vscode.Disposable {
  constructor(private readonly secrets:vscode.SecretStorage){}
  private panel?: vscode.WebviewPanel;
  private readonly sessions = new ProjectSessions();
  private busy = false;
  private readonly scenarioReports = new Map<string, { report: ScenarioEvidence; imported: boolean }>();
  private runAbort?: AbortController;
  private lastObservation?: { preview: RequestPreview; hash: string; observation: HttpObservation; assertion: StatusAssertion; media: MediaAssertion; headers: HeaderAssertion; body: BodyAssertion; manualBody: ManualBodyAssertion; manualStatus: ManualStatusAssertion; manualHeaders: readonly ManualHeaderAssertion[]; schema: SchemaAssertion; pointer: PointerAssertion; pointers: readonly PointerAssertion[] };
  private operationPage = 0;
  private diagnosticPage = 0;
  private pageInventory?: Inventory;
  private pageRoot?: string;

  private get selected(): string | undefined { return this.sessions.selected; }
  private get inventory(): Inventory | undefined { return this.sessions.inventory; }
  private set inventory(value: Inventory | undefined) { this.sessions.inventory = value; }
  private importFailed?: ImportFailure;
  private manualFailed = false;

  show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      return;
    }
    const labels = labelsFor(vscode.env.language);
    const panel = vscode.window.createWebviewPanel(
      'contractivo.controlCenter', labels.title, vscode.ViewColumn.One,
      { enableScripts: true, localResourceRoots: [] },
    );
    this.panel = panel;
    const receiver = panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (this.panel !== panel || !panel.active || !vscode.workspace.isTrusted || this.busy) return;
      const action = panelAction(message);
      if (!action) return;
      this.busy = true;
      try {
        if (action === 'select-project') await this.selectProject(panel);
        else if (action === 'add-manual') await this.addManual(panel);
        else if (action === 'edit-manual' || action === 'remove-manual') await this.changeManual(panel, action === 'remove-manual');
        else if (action === 'run-plan') await this.runPlan(panel);
        else if(isAdvancedAction(action)){
          const root=this.selected,folder=localFolders().find(item=>item.uri.toString()===root);
          if(root&&folder&&this.isCurrent(panel,root))await runAdvancedAction(action,{root,folder,labels,secrets:this.secrets,current:()=>this.isCurrent(panel,root),
            progress:async(title,work)=>{
              await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title,cancellable:true},async(_progress,token)=>{
                if(token.isCancellationRequested||!this.isCurrent(panel,root))return;
                const controller=new AbortController();this.runAbort=controller;
                const cancellation=token.onCancellationRequested(()=>controller.abort());
                try{await work(controller.signal);}finally{cancellation.dispose();if(this.runAbort===controller)this.runAbort=undefined;}
              });
            }});
        }
        else if (action === 'scenario-review' || action === 'scenario-import' || action === 'scenario-export' || action === 'scenario-clear') await this.manageScenario(panel, action);
        else if (action === 'evidence-baseline' || action === 'evidence-compare' || action === 'evidence-clear-baseline' || action === 'evidence-clear' || action === 'evidence-export' || action === 'evidence-import') await this.manageEvidence(panel, action);
        else if (action === 'approve-plan') await this.approvePlan(panel);
        else if (action === 'revoke-plan' && this.selected && this.isCurrent(panel, this.selected)) {
          this.sessions.revokeApproval();
        }
        else if (action === 'build-plan' && this.selected && this.isCurrent(panel, this.selected)) {
          try { this.sessions.buildPlan(Date.now()); }
          catch { await vscode.window.showInformationMessage(labels.planUnavailable); }
        }
        else if (action === 'preview-request') await this.previewRequest(panel);
        else if (action === 'edit-bindings') await this.previewRequest(panel, true);
        else if (action === 'configure-body') await this.configureBody(panel);
        else if (action === 'configure-status') await this.configureStatus(panel);
        else if (action === 'configure-headers') await this.configureHeaders(panel);
        else if (action === 'configure-pointer') await this.configurePointer(panel);
        else if(action==='manage-environments')await this.manageEnvironments(panel);
        else if (action === 'configure-environment') await this.configureEnvironment(panel);
        else if (action === 'clear-environment' && this.selected && this.isCurrent(panel, this.selected)) {
          this.sessions.environment = undefined;
        }
        else if (action === 'import-contract') await this.importContract(panel);
        else if (this.selected && this.inventory && this.isCurrent(panel, this.selected)) {
          if (action === 'next-operations') this.operationPage++;
          else if (action === 'previous-operations') this.operationPage--;
          else if (action === 'next-diagnostics') this.diagnosticPage++;
          else if (action === 'previous-diagnostics') this.diagnosticPage--;
        }
      } finally {
        this.busy = false;
        this.refresh();
      }
    });
    panel.onDidDispose(() => {
      receiver.dispose();
      if (this.panel === panel) {
        this.sessions.revokeApproval();
        this.runAbort?.abort();
        this.lastObservation = undefined;
        this.panel = undefined;
      }
    });
    this.refresh();
  }

  private async selectProject(panel: vscode.WebviewPanel): Promise<void> {
    const folders = localFolders();
    if (!folders.length) return;
    const picked = await vscode.window.showQuickPick(
      folders.map((folder) => ({ label: folder.name, description: folder.uri.fsPath, folder })),
      { placeHolder: labelsFor(vscode.env.language).picker },
    );
    if (!picked || this.panel !== panel || !vscode.workspace.isTrusted) return;
    const uri = picked.folder.uri.toString();
    if (!localFolders().some((folder) => folder.uri.toString() === uri)) return;
    if (this.selected !== uri) {
      this.importFailed = undefined;
      this.manualFailed = false;
    }
    this.sessions.select(uri);
  }

  private async verifySource(root: string, snapshot: Inventory): Promise<boolean> {
    if (snapshot.source.kind === 'manual') return true;
    const folder = localFolders().find((item) => item.uri.toString() === root);
    if (!folder) return false;
    try {
      const latest = await importWorkspaceContract(folder.uri.fsPath, join(folder.uri.fsPath, ...snapshot.source.path.split('/')));
      return latest.source.sha256 === snapshot.source.sha256;
    } catch { return false; }
  }

  private async runPlan(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    const snapshot = this.inventory;
    const preview = this.sessions.preview;
    const plan = this.sessions.plan(Date.now());
    if (!root || !snapshot || !preview || !plan || !this.sessions.isApproved(Date.now()) || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const current = () => this.isCurrent(panel, root) && this.inventory === snapshot &&
      this.sessions.plan(Date.now()) === plan && this.sessions.isApproved(Date.now());
    const choice = await vscode.window.showWarningMessage(isDisposableMutation(plan.request.method) ? labels.mutationRunWarning : labels.runWarning, {
      modal: true, detail: plan.request.method + ' ' + plan.request.url + Object.entries(serializeRequestHeaders(plan.request.bindings ?? []) ?? {}).map(([name, value]) => '\n' + labels.requestHeaderTitle + ': ' + name + ': ' + value).join('') + (plan.request.jsonBody === undefined ? '' : '\n' + labels.requestJsonTitle + ': ' + plan.request.jsonBody) + '\n' + labels.planHash + ': ' + plan.sha256  + '\n' + labels.manualStatusTitle + ': ' + (plan.request.statusExpectation ?? labels.manualBodyNone)  + '\n' + labels.manualHeadersTitle + ': ' + headerExpectationsLabel(labels, plan.request.headerExpectations) + '\n' + labels.manualBodyExpected + ': ' + bodyExpectationLabel(labels, plan.request.bodyExpectation) + '\n' + labels.pointerTitle + ': ' + pointerExpectationsLabel(labels, plan.request),
    }, labels.runStart);
    if (choice !== labels.runStart || !current()) return;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: labels.runProgress, cancellable: true },
      async (_progress, token) => {
        if (token.isCancellationRequested || !current()) return;
        const fresh = await this.verifySource(root, snapshot);
        if (token.isCancellationRequested || !current()) return;
        if (!fresh) {
          this.sessions.preview = undefined;
          await vscode.window.showInformationMessage(labels.approvalSourceChanged);
          return;
        }
        if (!this.sessions.consumeApproval(plan, Date.now())) return;
        const startedAt = Date.now();
        const controller = new AbortController();
        this.runAbort = controller;
        this.lastObservation = undefined;
        const cancellation = token.onCancellationRequested(() => controller.abort());
        try {
          const result = await executeDeclaredAssertions(snapshot, plan, controller.signal);
          if (this.isCurrent(panel, root) && this.sessions.preview === preview) {
            this.lastObservation = { preview, hash: plan.sha256, ...result };
            try { this.sessions.evidence?.append(plan, result, startedAt, Math.max(startedAt, Date.now())); }
            catch { await vscode.window.showWarningMessage(labels.evidenceFailed); }
          }
        } finally {
          cancellation.dispose();
          if (this.runAbort === controller) this.runAbort = undefined;
        }
      });
  }

  private async manageScenario(panel: vscode.WebviewPanel, action: 'scenario-review'|'scenario-import'|'scenario-export'|'scenario-clear'):Promise<void> {
    const root=this.selected, folder=localFolders().find(item=>item.uri.toString()===root);
    if(!root||!folder||!this.isCurrent(panel,root)) return;
    const current=()=>this.isCurrent(panel,root);
    const labels=labelsFor(vscode.env.language);
    try {
      if(action==='scenario-clear'){this.scenarioReports.delete(root);return;}
      if(action==='scenario-export'){
        const report=this.scenarioReports.get(root)?.report;
        if(!report)return;
        const picked=await vscode.window.showQuickPick([...evidenceFormats],{placeHolder:labels.evidenceFormat});
        const format=evidenceFormats.find(item=>item===picked);
        if(!format||!current())return;
        const detail=renderScenarioEvidence(report,format);
        const choice=await vscode.window.showWarningMessage(labels.evidenceExportWarning,{modal:true,detail},labels.evidenceSave,labels.evidenceCopy);
        if(!current())return;
        if(choice===labels.evidenceSave){await exportScenarioEvidenceFile(folder.uri.fsPath,report,format,current);if(current())await vscode.window.showInformationMessage(labels.evidenceSaved);}
        else if(choice===labels.evidenceCopy){await vscode.env.clipboard.writeText(detail);if(current())await vscode.window.showInformationMessage(labels.evidenceCopied);}
        return;
      }
      const picked=await vscode.window.showOpenDialog({defaultUri:folder.uri,canSelectFiles:true,canSelectFolders:false,canSelectMany:false,filters:{JSON:['json']},
        openLabel:action==='scenario-import'?labels.scenarioImport:labels.scenarioReview});
      if(!picked?.length||picked[0].scheme!=='file'||!current())return;
      if(action==='scenario-import'){
        const report=await importScenarioEvidence(folder.uri.fsPath,picked[0].fsPath);
        if(!current())return;
        const confirmed=await vscode.window.showWarningMessage(labels.scenarioImportWarning,{modal:true,detail:renderScenarioEvidence(report,'markdown')},labels.evidenceConfirm);
        if(confirmed===labels.evidenceConfirm&&current())this.scenarioReports.set(root,{report,imported:true});
        return;
      }
      const path=relative(folder.uri.fsPath,picked[0].fsPath).split(sep).join('/');
      const tagInput=await vscode.window.showInputBox({prompt:labels.scenarioTag,ignoreFocusOut:true});
      if(tagInput===undefined||!current())return;
      const tag=tagInput===''?undefined:tagInput;
      const selectionInput=await vscode.window.showInputBox({prompt:labels.scenarioSelection,ignoreFocusOut:true});
      if(selectionInput===undefined||!current())return;
      const filter=scenarioSelectionInput(selectionInput);
      const plan=await prepareScenario(folder.uri.fsPath,path,tag,Date.now(),false,filter);
      if(!current())return;
      // Exact values remain in the native confirmation only, never in the webview.
      const detail=[labels.planHash+': '+plan.sha256,labels.scenarioOmitted+': '+(plan.omitted.join(', ')||labels.none),
        ...plan.steps.map(({selected,plan:request,variants})=>[labels.scenarioStep+' '+selected.index+' · '+selected.step.id+' · '+request.request.method+' '+request.request.url,
          ...Object.entries(serializeRequestHeaders(request.request.bindings??[])??{}).map(([name,value])=>name+': '+value),
          labels.planHash+': '+request.sha256, 'dependsOn: '+(selected.step.dependsOn.join(', ')||labels.none),...(selected.step.capture?['Capture: '+selected.step.capture.name+' '+selected.step.capture.pointer+' ('+selected.step.capture.type+'): '+selected.step.capture.allowed.join(', ')]:[]),...(variants?variants.map(variant=>'Variant: '+variant.plan.request.url+' · '+variant.plan.sha256):[]),labels.manualStatusTitle+': '+(request.request.statusExpectation??labels.none),
          labels.manualHeadersTitle+': '+headerExpectationsLabel(labels,request.request.headerExpectations),
          labels.manualBodyExpected+': '+bodyExpectationLabel(labels,request.request.bodyExpectation),
          labels.pointerTitle+': '+pointerExpectationsLabel(labels,request.request)].join('\n'))].join('\n\n');
      const confirmed=await vscode.window.showWarningMessage(labels.scenarioRunWarning,{modal:true,detail},labels.runStart);
      if(confirmed!==labels.runStart||!current())return;
      await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:labels.scenarioProgress,cancellable:true},async(_progress,token)=>{
        if(token.isCancellationRequested||!current())return;
        const controller=new AbortController();
        this.runAbort=controller;
        const cancellation=token.onCancellationRequested(()=>controller.abort());
        let output='';
        try{
          const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['json','true']]);
          if(tag!==undefined)values.set('tag',tag);
          if(filter.step!==undefined)values.set('step',filter.step);
          if(filter.operation!==undefined)values.set('operation',filter.operation);
          await runScenarioCommand('scenario-run',values,folder.uri.fsPath,{stdout:value=>{output+=value;},stderr:()=>{}},controller.signal,Date.now,current);
          if(current()&&output)this.scenarioReports.set(root,{report:parseScenarioEvidence(output),imported:false});
          else if(current()&&!controller.signal.aborted)await vscode.window.showWarningMessage(labels.scenarioFailed);
        }finally{
          cancellation.dispose();
          if(this.runAbort===controller)this.runAbort=undefined;
        }
      });
    }catch{if(current())await vscode.window.showWarningMessage(labels.scenarioFailed);}
  }

  private async manageEvidence(panel: vscode.WebviewPanel, action: 'evidence-baseline' | 'evidence-compare' | 'evidence-clear-baseline' | 'evidence-clear' | 'evidence-export' | 'evidence-import'): Promise<void> {
    const root = this.selected, history = this.sessions.evidence;
    if (!root || !history || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const current = () => this.isCurrent(panel, root) && this.sessions.evidence === history;
    if (action === 'evidence-import') {
      const folder = localFolders().find((item) => item.uri.toString() === root);
      if (!folder) return;
      const picked = await vscode.window.showOpenDialog({
        defaultUri: folder.uri, canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
        filters: { JSON: ['json'] }, openLabel: labels.evidenceImport,
      });
      if (!picked?.length || picked[0].scheme !== 'file' || !current()) return;
      try {
        const report = await importEvidenceFile(folder.uri.fsPath, picked[0].fsPath);
        if (!current()) return;
        const confirmed = await vscode.window.showWarningMessage(labels.evidenceImportWarning, {
          modal: true, detail: renderEvidence(report,'markdown'),
        }, labels.evidenceConfirm);
        if (confirmed !== labels.evidenceConfirm || !current()) return;
        const status = history.importReport(report,Date.now());
        await vscode.window.showInformationMessage(status === 'added' ? labels.evidenceImported : labels.evidenceDuplicate);
      } catch { if (current()) await vscode.window.showWarningMessage(labels.evidenceImportFailed); }
      return;
    }
    const reports = history.reports(Date.now());
    if (!reports.length) return;
    if (action === 'evidence-clear-baseline') { history.clearBaseline(); return; }
    if (action === 'evidence-clear') {
      const confirmed = await vscode.window.showWarningMessage(labels.evidenceClearWarning, { modal: true }, labels.evidenceConfirm);
      if (confirmed === labels.evidenceConfirm && current()) history.clear();
      return;
    }
    if (action === 'evidence-compare') {
      const baseline = history.view(Date.now()).baselineId;
      if (!baseline || reports[0].runId === baseline) return;
      const confirmed = await vscode.window.showWarningMessage(labels.evidenceCompareWarning, { modal: true,
        detail: labels.evidenceBaseline + ': ' + baseline + '\n' + labels.evidenceLatest + ': ' + reports[0].runId }, labels.evidenceConfirm, labels.evidenceNotEquivalent);
      if (!current() || (confirmed !== labels.evidenceConfirm && confirmed !== labels.evidenceNotEquivalent)) return;
      history.compareLatest(confirmed === labels.evidenceConfirm, Date.now());
      return;
    }
    const picked = await vscode.window.showQuickPick(reports.map((report) => ({
      label: report.method + ' · ' + report.verdict + ' · ' + new Date(report.finishedAt).toISOString(),
      description: (history.provenance(report.runId) === 'imported' ? labels.evidenceImportedSource : labels.evidenceLocalSource) + ' · ' + report.runId, report,
    })), { placeHolder: action === 'evidence-baseline' ? labels.evidenceBaseline : labels.evidenceExport });
    if (!picked || !current() || !history.reports(Date.now()).includes(picked.report)) return;
    if (action === 'evidence-baseline') { history.chooseBaseline(picked.report.runId, Date.now()); return; }
    const selectedFormat = await vscode.window.showQuickPick([...evidenceFormats], { placeHolder: labels.evidenceFormat });
    const format = evidenceFormats.find((item) => item === selectedFormat);
    if (!format || !current() || !history.reports(Date.now()).includes(picked.report)) return;
    const folder = localFolders().find((item) => item.uri.toString() === root);
    if (!folder) return;
    try {
      const detail = renderEvidence(picked.report, format);
      const destination = join(folder.uri.fsPath, evidenceFilename(picked.report, format));
      const choice = await vscode.window.showWarningMessage(labels.evidenceExportWarning, { modal: true,
        detail: labels.evidenceDestination + ': ' + destination + '\n\n' + detail }, labels.evidenceSave, labels.evidenceCopy);
      if (!current() || !history.reports(Date.now()).includes(picked.report)) return;
      if (choice === labels.evidenceCopy) {
        await vscode.env.clipboard.writeText(detail);
        await vscode.window.showInformationMessage(labels.evidenceCopied);
      } else if (choice === labels.evidenceSave) {
        await exportEvidenceFile(folder.uri.fsPath, picked.report, format, current);
        await vscode.window.showInformationMessage(labels.evidenceSaved);
      }
    } catch { if (current()) await vscode.window.showWarningMessage(labels.evidenceFailed); }
  }

  private async approvePlan(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    const snapshot = this.inventory;
    const plan = this.sessions.plan(Date.now());
    if (!root || !snapshot || !plan || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const current = () => this.isCurrent(panel, root) && this.inventory === snapshot &&
      this.sessions.plan(Date.now()) === plan;
    const choice = await vscode.window.showWarningMessage(isDisposableMutation(plan.request.method) ? labels.mutationApprovalWarning : labels.approvalWarning, {
      modal: true,
      detail: [
        plan.request.method + ' ' + plan.request.url,
        ...(plan.request.jsonBody === undefined ? [] : [labels.requestJsonTitle + ': ' + plan.request.jsonBody]),
        ...Object.entries(serializeRequestHeaders(plan.request.bindings ?? []) ?? {}).map(([name, value]) => labels.requestHeaderTitle + ': ' + name + ': ' + value),
        labels.planHash + ': ' + plan.sha256,
        labels.planExpires + ': ' + new Date(plan.expiresAt).toISOString(),
        labels.environmentBudget + ': ' + plan.request.requestCount,
        labels.previewTimeout + ': ' + plan.request.requestTimeoutMs + ' ms',
        labels.planRunTimeout + ': ' + plan.runTimeoutMs + ' ms',
        labels.previewBytes + ': ' + plan.request.maxResponseBytes + ' B',
        labels.manualStatusTitle + ': ' + (plan.request.statusExpectation ?? labels.manualBodyNone),
        labels.manualHeadersTitle + ': ' + headerExpectationsLabel(labels, plan.request.headerExpectations),
        labels.manualBodyExpected + ': ' + bodyExpectationLabel(labels, plan.request.bodyExpectation),
        labels.pointerTitle + ': ' + pointerExpectationsLabel(labels, plan.request),
      ].join('\n'),
    }, labels.approvalConfirm);
    if (choice !== labels.approvalConfirm || !current()) return;
    const fresh = await this.verifySource(root, snapshot);
    if (!current()) return;
    if (!fresh) {
      this.sessions.preview = undefined;
      await vscode.window.showInformationMessage(labels.approvalSourceChanged);
      return;
    }
    if (current()) this.sessions.approve(plan, Date.now());
  }

  private async previewRequest(panel: vscode.WebviewPanel, edit = false): Promise<void> {
    const root = this.selected;
    const snapshot = this.inventory;
    const environment = this.sessions.environment;
    if (!root || !snapshot || !environment || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const previous = this.sessions.preview;
    const previews = availableRequestPreviews(snapshot, environment);
    const choices = parameterizedChoices(snapshot);
    if (!previews.length && !choices.length) {
      this.sessions.preview = undefined;
      await vscode.window.showInformationMessage(labels.previewUnavailable);
      return;
    }
    const current = () => this.isCurrent(panel, root) && this.inventory === snapshot && this.sessions.environment === environment && this.sessions.preview === previous;
    let choice: ParameterizedChoice | undefined;
    if (edit) {
      if (previous?.bindings === undefined) return;
      choice = choices.find((candidate) => candidate.operation.id === previous.operationId);
    } else {
      const items = [
      ...previews.map((preview) => ({ label: preview.method + ' ' + preview.url, preview, choice: undefined })),
      ...choices.map((choice) => ({ label: choice.operation.method + ' ' + choice.operation.path, preview: undefined, choice })),
    ];
      const picked = await vscode.window.showQuickPick(items, { placeHolder: labels.previewChoose });
      if (!picked || !current()) return;
      if (picked.preview) { this.sessions.preview = picked.preview; return; }
      choice = picked.choice;
    }
    if (!choice || !current()) return;
    const bindings: RequestBinding[] = [];
    for (const parameter of choice.parameters) {
      const type = parameter.scalarType ?? parameter.arrayItemType;
      const serialization = parameter.objectSerialization ?? parameter.arraySerialization;
      const fields = parameter.objectFields;
      const pathStyle = parameter.pathStyle;
      if ((!type && !fields) || (parameter.in !== 'path' && parameter.in !== 'query' && parameter.in !== 'header')) return;
      const old = edit ? previous?.bindings?.find((binding) => binding.in === parameter.in && binding.name === bindingName(binding.in, parameter.name))?.value : undefined;
      const makeBinding = (value: string): RequestBinding => ({ in: parameter.in as 'path' | 'query' | 'header', name: parameter.name, value,
        ...(serialization ? { serialization } : {}), ...(pathStyle ? { pathStyle } : {}) });
      const value = await vscode.window.showInputBox({
        ...(old === undefined ? {} : { value: old }),
        title: parameter.in + ' · ' + parameter.name + ' (' + (fields ? 'object · ' + serialization : type + (serialization ? '[] · ' + serialization : '')) + (pathStyle ? ' · ' + pathStyle : '') + ')',
        prompt: (fields ? labels.bindingObjectPrompt + ' ' + fields.map((field) => field.name + ':' + field.type + (field.required ? ' *' : '')).join(', ') : serialization ? labels.bindingArrayPrompt : labels.bindingPrompt) + (parameter.required ? '' : ' ' + labels.bindingOptional) + (parameter.constrained ? ' ' + labels.bindingConstraintHint : '') + (parameter.in === 'header' ? ' ' + labels.requestHeaderHint : ''),
        ignoreFocusOut: true,
        validateInput: (input) => (!parameter.required && input === '') ||
          (validDeclaredParameterValue(parameter, input) && normalizeBindings([makeBinding(input)]) !== undefined)
          ? undefined : parameter.constrained ? labels.bindingConstraintInvalid : fields ? labels.bindingObjectInvalid : serialization ? labels.bindingArrayInvalid : labels.bindingInvalid,
      });
      if (value === undefined || !current()) return;
      if (value !== '') bindings.push(makeBinding(value));
    }
    let jsonBody: string | undefined;
    if (choice.jsonBodyRule) {
      const selected = choice;
      jsonBody = await vscode.window.showInputBox({
        ...(edit && previous?.jsonBody !== undefined ? { value: previous.jsonBody } : {}),
        title: labels.requestJsonTitle, prompt: labels.requestJsonPrompt, ignoreFocusOut: true,
        validateInput: (input) => validDeclaredJsonBody(selected, input) ? undefined : labels.requestJsonInvalid,
      });
      if (jsonBody === undefined || !current()) return;
    }
    try {
      const preview = edit && previous
        ? editBoundRequestPreview(snapshot, environment, previous, bindings, jsonBody)
        : boundRequestPreview(snapshot, environment, choice.operation.id, bindings, jsonBody);
      if (current()) this.sessions.preview = preview;
    } catch {
      if (current()) await vscode.window.showInformationMessage(labels.previewUnavailable);
    }
  }

  private async configureHeaders(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    const preview = this.sessions.preview;
    if (!root || !preview || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const current = () => this.isCurrent(panel, root) && this.sessions.preview === preview;
    const items = preview.headerExpectations ?? [];
    const { headerExpectations: _old, ...request } = preview;
    const save = (list: readonly HeaderExpectation[]) => {
      if (current()) this.sessions.preview = Object.freeze({ ...request, ...(list.length ? { headerExpectations: Object.freeze([...list]) } : {}) });
    };
    const choice = await vscode.window.showQuickPick([
      ...assertionHeaders.filter((name) => items.length < MAX_HEADER_EXPECTATIONS || items.some((item) => item.name === name))
        .map((name) => ({ label: name, name, clear: false as const })),
      { label: labels.pointerClear, name: undefined, clear: true as const },
    ], { placeHolder: labels.manualHeadersConfigure });
    if (!choice || !current()) return;
    if (choice.clear) { save([]); return; }
    const name = choice.name;
    if (!name) return;
    const previous = items.find((item) => item.name === name);
    const selected = await vscode.window.showQuickPick([
      ...headerOperators.filter((operator) => operator !== 'mediaType' || name === 'content-type')
        .map((operator) => ({ label: labels['header_' + operator as keyof typeof labels], operator })),
      { label: labels.pointerRemove, operator: undefined },
    ], { placeHolder: name });
    if (!selected || !current()) return;
    const operator = selected.operator;
    if (operator === undefined) { save(items.filter((item) => item.name !== name)); return; }
    let value: string | undefined;
    if (operator === 'equals' || operator === 'mediaType') {
      value = await vscode.window.showInputBox({
        title: name, prompt: labels.manualHeadersPrompt, ignoreFocusOut: true,
        value: previous?.operator === operator ? previous.value : undefined,
        validateInput: (input) => validHeaderExpectation({ name, operator, value: input }) ? undefined : labels.manualHeadersInvalid,
      });
      if (value === undefined || !current()) return;
    }
    const candidate = { name, operator, ...(value !== undefined ? { value } : {}) };
    if (!validHeaderExpectation(candidate)) return;
    const next = [...items];
    const index = next.findIndex((item) => item.name === name);
    if (index >= 0) next[index] = Object.freeze(candidate);
    else next.push(Object.freeze(candidate));
    save(next);
  }

  private async configureStatus(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    const preview = this.sessions.preview;
    if (!root || !preview || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const value = await vscode.window.showInputBox({
      title: labels.manualStatusTitle, prompt: labels.manualStatusPrompt,
      value: preview.statusExpectation ?? '', placeHolder: '200,202,400-404',
      ignoreFocusOut: true,
      validateInput: (input) => input === '' || isStatusExpectation(input) ? undefined : labels.manualStatusInvalid,
    });
    if (value === undefined || !this.isCurrent(panel, root) || this.sessions.preview !== preview ||
        (value !== '' && !isStatusExpectation(value))) return;
    const { statusExpectation: _old, ...request } = preview;
    this.sessions.preview = Object.freeze({ ...request, ...(value === '' ? {} : { statusExpectation: value }) });
  }

  private async configureBody(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    const preview = this.sessions.preview;
    if (!root || !preview || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const picked = await vscode.window.showQuickPick(
      ([undefined, 'present', 'absent'] as const).map((expectation) => ({
        label: bodyExpectationLabel(labels, expectation), expectation,
      })),
      { placeHolder: labels.manualBodyConfigure },
    );
    if (!picked || !this.isCurrent(panel, root) || this.sessions.preview !== preview) return;
    const { bodyExpectation: _old, ...request } = preview;
    this.sessions.preview = Object.freeze({
      ...request, ...(picked.expectation ? { bodyExpectation: picked.expectation } : {}),
    });
  }

  private async configurePointer(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    const preview = this.sessions.preview;
    if (!root || !preview || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const current = () => this.isCurrent(panel, root) && this.sessions.preview === preview;
    const list = requestPointerExpectations(preview);
    const { pointerExpectation: _old, pointerExpectations: _list, ...request } = preview;
    const save = (items: readonly PointerExpectation[]) => {
      const next = Object.freeze({ ...request, ...(items.length ? { pointerExpectations: Object.freeze([...items]) } : {}) });
      if (current() && validRequestPointerExpectations(next)) this.sessions.preview = next;
    };
    let index = list.length;
    if (list.length) {
      const actions = [
        ...(list.length < MAX_POINTER_EXPECTATIONS ? [{ label: labels.pointerAdd, index: list.length }] : []),
        ...list.map((item, i) => ({ label: pointerExpectationLabel(labels, item), index: i })),
        { label: labels.pointerClear, index: -1 },
      ];
      const action = await vscode.window.showQuickPick(actions, { placeHolder: labels.pointerConfigure });
      if (!action || !current()) return;
      if (action.index === -1) { save([]); return; }
      index = action.index;
      if (index < list.length) {
        const edit = await vscode.window.showQuickPick([
          { label: labels.pointerEdit, remove: false }, { label: labels.pointerRemove, remove: true },
        ], { placeHolder: pointerExpectationLabel(labels, list[index]) });
        if (!edit || !current()) return;
        if (edit.remove) { save(list.filter((_, i) => i !== index)); return; }
      }
    }
    const previous = list[index];
    const picked = await vscode.window.showQuickPick(
      pointerOperators.map((operator) => ({ label: labels['pointer_' + operator as keyof typeof labels], operator })),
      { placeHolder: labels.pointerConfigure },
    );
    if (!picked || !current()) return;
    const pointer = await vscode.window.showInputBox({
      title: labels.pointerTitle, prompt: labels.pointerPrompt,
      value: previous?.pointer ?? '/id', ignoreFocusOut: true,
      validateInput: (value) => pointerTokens(value) === undefined ? labels.pointerInvalid : undefined,
    });
    if (pointer === undefined || !current() || pointerTokens(pointer) === undefined) return;
    const operator = picked.operator;
    let operand: string | undefined;
    if (needsPointerOperand(operator)) {
      operand = await vscode.window.showInputBox({
        title: labels.pointerTitle,
        prompt: operator === 'uniqueBy' ? labels.pointerUniquePrompt : operator === 'equals' || operator === 'contains' ? labels.pointerScalarPrompt : operator === 'range' ? labels.pointerDecimalPrompt : labels.pointerBoundsPrompt,
        value: previous?.operator === operator ? previous.operand : undefined,
        placeHolder: operator === 'uniqueBy' ? '/id' : operator === 'equals' || operator === 'contains' ? '"synthetic"' : '[0,10]',
        ignoreFocusOut: true,
        validateInput: (value) => validPointerOperand(operator, value) ? undefined : labels.pointerOperandInvalid,
      });
      if (operand === undefined || !current() || !validPointerOperand(operator, operand)) return;
    }
    const item = Object.freeze({ pointer, operator, ...(operand !== undefined ? { operand } : {}) });
    const next = [...list];
    next[index] = item;
    const candidate = { ...request, pointerExpectations: next };
    if (!validRequestPointerExpectations(candidate)) {
      await vscode.window.showInformationMessage(labels.pointerDuplicate);
      return;
    }
    save(next);
  }

  private async manageEnvironments(panel:vscode.WebviewPanel):Promise<void>{
    const root=this.selected,folder=localFolders().find(item=>item.uri.toString()===root);
    if(!root||!folder||!this.isCurrent(panel,root))return;
    const current=()=>this.isCurrent(panel,root),l=labelsFor(vscode.env.language);
    const choice=await vscode.window.showQuickPick([
      {label:l.profileInit,id:'init'},{label:l.profileSelect,id:'select'},{label:l.profileSave,id:'put'},{label:l.profileDelete,id:'delete'}
    ],{placeHolder:l.profileManage});
    if(!choice||!current())return;
    const approve=async(detail:string)=>await vscode.window.showWarningMessage(l.catalogWriteWarning,{modal:true,detail},l.evidenceConfirm)===l.evidenceConfirm&&current();
    try{
      const path=folder.uri.fsPath;
      if(choice.id==='init'){
        if(await approve('contractivo-environments.json'))await changeProfiles(path,'init',undefined,undefined,undefined,current);
        return;
      }
      const read=await readProfiles(path);if(!current())return;
      if(choice.id==='put'){
        const base=this.sessions.environment?.baseUrl;
        if(!base){await vscode.window.showInformationMessage(l.environmentConfigure);return;}
        const id=await vscode.window.showInputBox({title:l.profileSave,ignoreFocusOut:true,validateInput:value=>validAlias(value)?undefined:l.advancedFailed});
        if(id&&current()&&await approve(id+' · '+base+'\n'+read.sha256))await changeProfiles(path,'put',id,base,read.sha256,current);
      }else{
        const selected=await vscode.window.showQuickPick(read.store.profiles.map(profile=>({label:profile.id,description:profile.baseUrl,profile})),{placeHolder:choice.label});
        if(!selected||!current())return;
        if(choice.id==='select')this.sessions.environment=localEnvironment(selected.profile.baseUrl);
        else if(await approve(selected.label+'\n'+read.sha256))await changeProfiles(path,'delete',selected.label,undefined,read.sha256,current);
      }
    }catch{if(current())await vscode.window.showWarningMessage(l.advancedFailed);}
  }

  private async configureEnvironment(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    if (!root || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const input = await vscode.window.showInputBox({
      title: labels.environmentConfigure,
      prompt: labels.environmentPrompt,
      value: this.sessions.environment?.baseUrl ?? 'http://127.0.0.1:8080',
      ignoreFocusOut: true,
      validateInput: (value) => {
        try { localEnvironment(value); return undefined; }
        catch { return labels.environmentInvalid; }
      },
    });
    if (input === undefined || !this.isCurrent(panel, root)) return;
    try { this.sessions.environment = localEnvironment(input); }
    catch { /* Preserve the previous profile on invalid input. */ }
  }

  private async importContract(panel: vscode.WebviewPanel): Promise<void> {
    const project = localFolders().find((folder) => folder.uri.toString() === this.selected);
    if (!project || !vscode.workspace.isTrusted) return;
    const root = project.uri.toString();
    const picked = await vscode.window.showOpenDialog({
      defaultUri: project.uri,
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { OpenAPI: ['json', 'yaml', 'yml'] },
      openLabel: labelsFor(vscode.env.language).importContract,
    });
    if (!picked?.length || picked[0].scheme !== 'file' || !this.isCurrent(panel, root)) return;
    this.importFailed = undefined;
    this.manualFailed = false;
    if (this.inventory?.source.kind === 'manual' && !await this.confirmReplacement(panel, root)) return;
    try {
      const inventory = await importWorkspaceContract(project.uri.fsPath, picked[0].fsPath);
      if (!this.isCurrent(panel, root)) return;
      this.inventory = inventory;
    } catch (error) {
      if (!this.isCurrent(panel, root)) return;
      // Do not expose filesystem paths, raw input or parser exception text.
      this.importFailed = classifyImportFailure(error);
    }
  }

  private async confirmReplacement(panel: vscode.WebviewPanel, root: string): Promise<boolean> {
    const labels = labelsFor(vscode.env.language);
    const choice = await vscode.window.showWarningMessage(labels.replaceInventoryWarning, { modal: true }, labels.confirmReplace);
    return choice === labels.confirmReplace && this.isCurrent(panel, root);
  }

  private async addManual(panel: vscode.WebviewPanel): Promise<void> {
    const root = this.selected;
    if (!root || !this.isCurrent(panel, root)) return;
    const labels = labelsFor(vscode.env.language);
    const pickedMethod = await vscode.window.showQuickPick([...HTTP_METHODS], { placeHolder: labels.manualMethod });
    const method = HTTP_METHODS.find((candidate) => candidate === pickedMethod);
    if (!method || !this.isCurrent(panel, root)) return;
    const path = await vscode.window.showInputBox({
      title: labels.manualPath,
      prompt: labels.manualPathHint,
      placeHolder: '/orders/{id}',
      ignoreFocusOut: true,
    });
    if (path === undefined || !this.isCurrent(panel, root)) return;
    this.manualFailed = false;
    this.importFailed = undefined;
    try {
      const current = this.inventory?.source.kind === 'manual' ? this.inventory.operations : [];
      const next = manualInventory([...current, { method, path }]);
      if (this.inventory?.source.kind === 'openapi' && !await this.confirmReplacement(panel, root)) return;
      if (this.isCurrent(panel, root)) this.inventory = next;
    } catch {
      if (this.isCurrent(panel, root)) this.manualFailed = true;
    }
  }

  private async changeManual(panel: vscode.WebviewPanel, remove: boolean): Promise<void> {
    const root = this.selected;
    const snapshot = this.inventory;
    if (!root || !snapshot || snapshot.source.kind !== 'manual' || !this.isCurrent(panel, root)) return;
    const current = () => this.isCurrent(panel, root) && this.inventory === snapshot;
    const labels = labelsFor(vscode.env.language);
    const picked = await vscode.window.showQuickPick(
      snapshot.operations.map((operation) => ({ label: operation.method + ' ' + operation.path, operation })),
      { placeHolder: remove ? labels.removeManual : labels.editManual },
    );
    if (!picked || !current()) return;
    try {
      if (remove) {
        const confirmed = await vscode.window.showWarningMessage(
          labels.removeManualWarning + ' ' + picked.label, { modal: true }, labels.confirmRemove,
        );
        if (confirmed !== labels.confirmRemove || !current()) return;
        this.inventory = changeManualOperation(snapshot, picked.operation.id);
      } else {
        const pickedMethod = await vscode.window.showQuickPick([...HTTP_METHODS], { placeHolder: labels.manualMethod });
        const method = HTTP_METHODS.find((candidate) => candidate === pickedMethod);
        if (!method || !current()) return;
        const path = await vscode.window.showInputBox({
          title: labels.manualPath,
          prompt: labels.manualPathHint,
          value: picked.operation.path,
          ignoreFocusOut: true,
        });
        if (path === undefined || !current()) return;
        this.inventory = changeManualOperation(snapshot, picked.operation.id, { method, path });
      }
      this.manualFailed = false;
      this.importFailed = undefined;
    } catch {
      if (current()) {
        this.importFailed = undefined;
        this.manualFailed = true;
      }
    }
  }

  private isCurrent(panel: vscode.WebviewPanel, root: string): boolean {
    return this.panel === panel && vscode.workspace.isTrusted && this.selected === root &&
      localFolders().some((folder) => folder.uri.toString() === root);
  }

  refresh(): void {
    const folders = localFolders();
    this.sessions.reconcile(folders.map((folder) => folder.uri.toString()), vscode.workspace.isTrusted);
    for(const key of this.scenarioReports.keys())if(!vscode.workspace.isTrusted||!folders.some(folder=>folder.uri.toString()===key))this.scenarioReports.delete(key);
    const project = folders.find((folder) => folder.uri.toString() === this.selected);
    if (!project || !vscode.workspace.isTrusted) {
      this.runAbort?.abort();
      this.importFailed = undefined;
      this.manualFailed = false;
    }
    if (this.pageInventory !== this.inventory || this.pageRoot !== this.selected) {
      this.operationPage = 0;
      this.diagnosticPage = 0;
      this.pageInventory = this.inventory;
      this.pageRoot = this.selected;
    }
    this.operationPage = inventoryPage(this.inventory?.operations ?? [], this.operationPage).page;
    this.diagnosticPage = inventoryPage(this.inventory?.diagnostics ?? [], this.diagnosticPage).page;
    if (this.lastObservation?.preview !== this.sessions.preview) this.lastObservation = undefined;
    if (!this.panel) return;
    const now = Date.now();
    this.panel.webview.html = renderPanel(randomBytes(16).toString('hex'), labelsFor(vscode.env.language), {
      trusted: vscode.workspace.isTrusted,
      hasWorkspace: folders.length > 0,
      project: project?.name,
      inventory: this.inventory,
      environment: this.sessions.environment,
      preview: this.sessions.preview,
      plan: this.sessions.plan(now),
      approved: this.sessions.isApproved(now),
      observation: this.lastObservation,
      evidence: this.sessions.evidence?.view(now),
      scenario: this.selected && this.scenarioReports.has(this.selected) ? summarizeScenario(this.scenarioReports.get(this.selected)!.report,this.scenarioReports.get(this.selected)!.imported) : undefined,
      importFailed: this.importFailed,
      manualFailed: this.manualFailed,
      operationPage: this.operationPage,
      diagnosticPage: this.diagnosticPage,
    });
  }

  dispose(): void {
    this.runAbort?.abort();
    this.lastObservation = undefined;
    this.sessions.reconcile([], false);
    this.scenarioReports.clear();
    this.pageInventory = undefined;
    this.pageRoot = undefined;
    this.panel?.dispose();
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const center = new ControlCenter(context.secrets);
  const launcher = vscode.window.createTreeView('contractivo.launcher', {
    treeDataProvider: {
      getTreeItem: (item: vscode.TreeItem) => item,
      getChildren: () => [],
    },
  });
  context.subscriptions.push(
    center,
    launcher,
    vscode.commands.registerCommand('contractivo.openControlCenter', () => center.show()),
    launcher.onDidChangeVisibility(({ visible }) => { if (visible) center.show(); }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => center.refresh()),
    vscode.workspace.onDidGrantWorkspaceTrust(() => center.refresh()),
  );
  if (launcher.visible) center.show();
}
