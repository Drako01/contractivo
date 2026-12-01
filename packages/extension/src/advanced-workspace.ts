import * as vscode from 'vscode';
import { createHash } from 'node:crypto';
import { relative,sep,resolve } from 'node:path';
import { validAlias,validTestToken } from '../../core/src/test-identity.ts';
import { workspaceRelative } from '../../application/src/local-request-config.ts';
import { importCollection } from '../../application/src/import-collection.ts';
import { consumerCompatibility } from '../../application/src/consumer-compatibility.ts';
import { generateNegative } from '../../application/src/generate-negative.ts';
import { prepareScenario,runScenarioCommand,scenarioSelectionInput } from '../../application/src/scenario-runner.ts';
import { importAnyEvidence,renderAdvancedEvidence,vinculivoEnvelope } from '../../adapters/src/advanced-evidence.ts';
import { renderEvidence } from '../../adapters/src/run-evidence.ts';
import { renderScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import { exportEvidenceFile,exportScenarioEvidenceFile,exportAdvancedEvidenceFile,exportVinculivoFile } from '../../adapters/src/evidence-file.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { preparePagination,paginationCommand } from '../../application/src/pagination.ts';
import { prepareFixture,fixtureCommand } from '../../application/src/fixture-lifecycle.ts';
import { prepareAuthorizationMatrix,matrixCommand,matrixSelectionInput } from '../../application/src/authorization-matrix.ts';
import { readCatalog,pruneCatalog,catalogCommand,catalogFilename } from '../../application/src/catalog.ts';
import { serializeRequestHeaders } from '../../core/src/request-bindings.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { bodyExpectationLabel,headerExpectationsLabel,pointerExpectationsLabel } from './labels.ts';
import type { Labels } from './labels.ts';
import type { AdvancedAction } from './advanced-panel.ts';

type Context=Readonly<{root:string;folder:vscode.WorkspaceFolder;labels:Labels;secrets:vscode.SecretStorage;current:()=>boolean;
  progress:(title:string,work:(signal:AbortSignal)=>Promise<void>)=>Promise<void>}>;
export function identityKey(root:string,alias:string):string{
  if(!validAlias(alias)||alias==='anonymous')throw new Error('INVALID_ALIAS');
  return 'contractivo.test.'+createHash('sha256').update(root,'utf8').digest('hex')+'.'+alias;
}
async function fileInput(ctx:Context,label:string,filters:Record<string,string[]>={JSON:['json']}):Promise<string|undefined>{
  const picked=await vscode.window.showOpenDialog({defaultUri:ctx.folder.uri,canSelectFiles:true,canSelectFolders:false,canSelectMany:false,filters,openLabel:label});
  if(!ctx.current()||!picked?.length||picked[0].scheme!=='file')return;
  const path=relative(ctx.folder.uri.fsPath,picked[0].fsPath).split(sep).join('/');
  if(!workspaceRelative(path))throw new Error('INVALID_SOURCE');return path;
}
function reviewPlan(labels:Labels,plan:ExecutionPlan):string{
  const r=plan.request;
  return [r.method+' '+r.url,...(r.identity?[labels.identityAlias+': '+r.identity.alias+' · '+r.identity.scheme]:[]),
    ...Object.entries(serializeRequestHeaders(r.bindings??[])??{}).map(([key,value])=>key+': '+value),
    ...(r.jsonBody===undefined?[]:[labels.requestJsonTitle+': '+r.jsonBody]),labels.planHash+': '+plan.sha256,
    labels.manualStatusTitle+': '+(r.statusExpectation??labels.none),labels.manualHeadersTitle+': '+headerExpectationsLabel(labels,r.headerExpectations),
    labels.manualBodyExpected+': '+bodyExpectationLabel(labels,r.bodyExpectation),labels.pointerTitle+': '+pointerExpectationsLabel(labels,r)].join('\n');
}
async function confirm(ctx:Context,message:string,detail:string,action:string):Promise<boolean>{
  return await vscode.window.showWarningMessage(message,{modal:true,detail},action)===action&&ctx.current();
}
async function resultDialog(ctx:Context,code:number,output:string):Promise<void>{
  if(!ctx.current())return;
  if(!output){await vscode.window.showWarningMessage(ctx.labels.advancedFailed);return;}
  const picked=await vscode.window.showWarningMessage(ctx.labels.scenarioExit+': '+code,{modal:true,detail:output},ctx.labels.evidenceCopy);
  if(picked===ctx.labels.evidenceCopy&&ctx.current())await vscode.env.clipboard.writeText(output);
}
async function manageIdentity(ctx:Context):Promise<void>{
  const l=ctx.labels;
  const action=await vscode.window.showQuickPick([{label:l.identityStore,id:'store'},{label:l.identityDelete,id:'delete'}],{placeHolder:l.identityManage});
  if(!action||!ctx.current())return;
  const alias=await vscode.window.showInputBox({title:l.identityAlias,ignoreFocusOut:true,validateInput:value=>validAlias(value)&&value!=='anonymous'?undefined:l.advancedFailed});
  if(!alias||!ctx.current())return;
  const key=identityKey(ctx.root,alias);
  if(action.id==='delete'){
    if(await confirm(ctx,l.identityDelete,alias,l.evidenceConfirm))await ctx.secrets.delete(key);
    return;
  }
  const value=await vscode.window.showInputBox({title:l.identityStore,prompt:l.identityWarning,password:true,ignoreFocusOut:true,validateInput:value=>validTestToken(value)?undefined:l.advancedFailed});
  if(value===undefined||!ctx.current()||!validTestToken(value))return;
  if(await confirm(ctx,l.identityWarning,alias,l.evidenceConfirm))await ctx.secrets.store(key,value);
}
async function manageCatalog(ctx:Context):Promise<void>{
  const l=ctx.labels;
  const name=await vscode.window.showInputBox({title:l.catalogManage,prompt:l.catalogName,value:'default',ignoreFocusOut:true,validateInput:value=>validAlias(value)?undefined:l.advancedFailed});
  if(!name||!ctx.current())return;
  const pick=await vscode.window.showQuickPick([
    {label:l.catalogInit,id:'catalog-init'},{label:l.catalogList,id:'catalog-list'},{label:l.catalogAdd,id:'catalog-add'},
    {label:l.catalogEdit,id:'catalog-edit'},{label:l.catalogDuplicate,id:'catalog-duplicate'},{label:l.catalogDelete,id:'catalog-delete'},
    {label:l.catalogGet,id:'catalog-get'},{label:l.catalogReport,id:'catalog-add-report'},{label:l.catalogBaseline,id:'catalog-baseline'},{label:l.catalogPrune,id:'catalog-prune'}
  ],{placeHolder:l.catalogManage});
  if(!pick||!ctx.current())return;
  const values=new Map<string,string>([['catalog',name]]);
  const command=pick.id;
  if(command!=='catalog-init'){
    const read=await readCatalog(ctx.folder.uri.fsPath,name);
    if(!ctx.current())return;
    const catalog=pruneCatalog(read.catalog,Date.now());
    values.set('expect',read.sha256);
    if(['catalog-edit','catalog-delete','catalog-duplicate','catalog-get'].includes(command)){
      const selected=await vscode.window.showQuickPick(catalog.scenarios.map(s=>({label:s.id,description:s.definition.steps.length+' '+l.scenarioSteps})),{placeHolder:pick.label});
      if(!selected||!ctx.current())return;values.set('id',selected.label);
    }
    if(command==='catalog-add'||command==='catalog-duplicate'){
      const id=await vscode.window.showInputBox({title:pick.label,ignoreFocusOut:true,validateInput:value=>validAlias(value)?undefined:l.advancedFailed});
      if(!id||!ctx.current())return;values.set(command==='catalog-add'?'id':'new-id',id);
    }
    if(command==='catalog-list'){
      const filter=await vscode.window.showInputBox({prompt:l.catalogFilter,ignoreFocusOut:true,validateInput:value=>!value||validAlias(value)?undefined:l.advancedFailed});
      if(filter===undefined||!ctx.current())return;if(filter)values.set('query',filter);
    }
    if(['catalog-add','catalog-edit','catalog-add-report'].includes(command)){
      const path=await fileInput(ctx,pick.label);if(!path)return;values.set('input',path);
    }
    if(command==='catalog-baseline'){
      const selected=await vscode.window.showQuickPick(catalog.reports.map(report=>({label:report.runId,description:report.kind+' · '+report.digest.slice(0,12)})),{placeHolder:l.catalogBaseline});
      if(!selected||!ctx.current())return;values.set('id',selected.label);
    }
  }
  if(command!=='catalog-list'&&command!=='catalog-get'){
    if(!await confirm(ctx,l.catalogWriteWarning,catalogFilename(name)+'\n'+pick.label+'\n'+(values.get('expect')??''),l.evidenceConfirm))return;
    values.set('write','true');
  }
  let stdout='';
  const code=await catalogCommand(command,values,ctx.folder.uri.fsPath,{stdout:value=>{stdout+=value;},stderr:()=>{}},new AbortController().signal,Date.now,ctx.current);
  await resultDialog(ctx,code,stdout);
}
export async function runAdvancedAction(action:AdvancedAction,ctx:Context):Promise<void>{
  if(!ctx.current())return;
  const l=ctx.labels;
  try{
    const workspaceRoot=ctx.folder.uri.fsPath;
    if(action==='collection-import'||action==='consumer-check'){
      const input=await fileInput(ctx,action==='collection-import'?l.collectionImport:l.consumerCheck,action==='collection-import'?{Collection:['json','bru']}:{JSON:['json']});if(!input)return;
      const contract=await fileInput(ctx,l.contract,{OpenAPI:['json','yaml','yml']});if(!contract)return;
      if(action==='consumer-check'){
        const report=await consumerCompatibility(workspaceRoot,input,contract);
        await resultDialog(ctx,report.exitCode,JSON.stringify(report,null,2));return;
      }
      const format=input.endsWith('.bru')?'bruno':'postman';
      const base=await vscode.window.showInputBox({title:l.environmentTitle,value:'http://127.0.0.1:8080',ignoreFocusOut:true,validateInput:value=>{try{localEnvironment(value);return undefined;}catch{return l.advancedFailed;}}});
      if(!base||!ctx.current())return;
      const report=await importCollection(workspaceRoot,input,format,contract,base);
      await resultDialog(ctx,0,JSON.stringify(report,null,2));return;
    }
    if(action==='negative-generate'){
      const input=await fileInput(ctx,l.negativeGenerate);if(!input)return;
      const report=await generateNegative(workspaceRoot,input,42,8);
      await resultDialog(ctx,0,JSON.stringify(report,null,2));return;
    }
    if(action==='consumer-review'){
      const path=await fileInput(ctx,l.consumerReview);if(!path)return;
      const tagInput=await vscode.window.showInputBox({prompt:l.scenarioTag,ignoreFocusOut:true});
      if(tagInput===undefined||!ctx.current())return;
      const tag=tagInput||undefined;
      const selectionInput=await vscode.window.showInputBox({prompt:l.scenarioSelection,ignoreFocusOut:true});
      if(selectionInput===undefined||!ctx.current())return;
      const filter=scenarioSelectionInput(selectionInput);
      const plan=await prepareScenario(workspaceRoot,path,tag,Date.now(),true,filter);
      if(!ctx.current()||!await confirm(ctx,l.consumerWarning,l.planHash+': '+plan.sha256+'\n'+l.scenarioOmitted+': '+(plan.omitted.join(', ')||l.none)+'\n\n'+plan.steps.map(step=>reviewPlan(l,step.plan)).join('\n\n'),l.runStart))return;
      await ctx.progress(l.consumerReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['json','true']]);
        if(tag!==undefined)values.set('tag',tag);
        if(filter.step!==undefined)values.set('step',filter.step);
        if(filter.operation!==undefined)values.set('operation',filter.operation);
        let stdout='';const code=await runScenarioCommand('consumer-run',values,workspaceRoot,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,ctx.current);
        await resultDialog(ctx,code,stdout);
      });return;
    }
    if(action==='evidence-exchange'){
      const path=await fileInput(ctx,l.evidenceExchange);if(!path)return;
      const report=await importAnyEvidence(workspaceRoot,resolve(workspaceRoot,path));if(!ctx.current())return;
      const format=await vscode.window.showQuickPick(['json','markdown','junit','Vinculivo'] as const,{placeHolder:l.reportFormat});if(!ctx.current()||(format!=='json'&&format!=='markdown'&&format!=='junit'&&format!=='Vinculivo'))return;
      const output=format==='Vinculivo'?JSON.stringify(vinculivoEnvelope(report),null,2):report.kind==='single-request'?renderEvidence(report,format):report.kind==='scenario-run'?renderScenarioEvidence(report,format):renderAdvancedEvidence(report,format);
      if(!await confirm(ctx,l.catalogWriteWarning,output,l.evidenceConfirm))return;
      if(format==='Vinculivo')await exportVinculivoFile(workspaceRoot,report,ctx.current);
      else if(report.kind==='single-request')await exportEvidenceFile(workspaceRoot,report,format,ctx.current);
      else if(report.kind==='scenario-run')await exportScenarioEvidenceFile(workspaceRoot,report,format,ctx.current);
      else await exportAdvancedEvidenceFile(workspaceRoot,report,format,ctx.current);
      await resultDialog(ctx,0,output);return;
    }
    if(action==='identity-manage'){await manageIdentity(ctx);return;}
    if(action==='catalog-manage'){await manageCatalog(ctx);return;}
    if(action==='pagination-review'){
      const path=await fileInput(ctx,l.paginationReview);if(!path)return;
      const root=ctx.folder.uri.fsPath,plan=await preparePagination(root,path,Date.now());if(!ctx.current())return;
      const detail=l.planHash+': '+plan.sha256+'\n\n'+plan.steps.map(step=>reviewPlan(l,step.plan)+'\n'+JSON.stringify(step.rule)).join('\n\n');
      if(!await confirm(ctx,l.paginationWarning,detail,l.runStart))return;
      await ctx.progress(l.paginationReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['json','true']]);
        let stdout='';const code=await paginationCommand('pagination-run',values,root,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,ctx.current);
        await resultDialog(ctx,code,stdout);
      });return;
    }
    const fixture=action==='fixture-review',path=await fileInput(ctx,fixture?l.fixtureReview:l.matrixReview);
    if(!path)return;
    const root=ctx.folder.uri.fsPath;
    if(fixture){
      const plan=await prepareFixture(root,path,Date.now());
      if(!ctx.current())return;
      const detail=l.planHash+': '+plan.sha256+'\n\n'+plan.steps.map(step=>step.phase+'\n'+reviewPlan(l,step.plan)).join('\n\n');
      if(!await confirm(ctx,l.fixtureWarning,detail,l.evidenceConfirm))return;
      if(!await confirm(ctx,l.cleanupWarning,l.planHash+': '+plan.sha256,l.runStart))return;
      if(plan.replay&&!await confirm(ctx,l.replayWarning,l.planHash+': '+plan.sha256,l.runStart))return;
      if(plan.transition&&!await confirm(ctx,l.transitionWarning,l.planHash+': '+plan.sha256,l.runStart))return;
      await ctx.progress(l.fixtureReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['allow-mutation','true'],['confirm-cleanup','true'],['json','true']]);
        if(plan.replay)values.set('confirm-replay','true');
        if(plan.transition)values.set('confirm-transition','true');
        let stdout='';const code=await fixtureCommand('fixture-run',values,root,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,ctx.current);
        await resultDialog(ctx,code,stdout);
      });
    }else{
      const selection=await vscode.window.showInputBox({prompt:l.matrixSelection,ignoreFocusOut:true});
      if(selection===undefined||!ctx.current())return;
      const filter=matrixSelectionInput(selection);
      const plan=await prepareAuthorizationMatrix(root,path,Date.now(),filter);
      if(!ctx.current())return;
      const detail=l.planHash+': '+plan.sha256+'\n'+l.scenarioOmitted+': '+(plan.omitted.join(', ')||l.none)+'\n\n'+plan.steps.map(step=>step.index+' · '+step.kind+' · '+step.item.expect+' · '+step.item.owner+'\n'+reviewPlan(l,step.plan)).join('\n\n');
      if(!await confirm(ctx,l.matrixWarning,detail,l.runStart))return;
      await ctx.progress(l.matrixReview,async signal=>{
        const values=new Map([['config',path],['created-at',String(plan.createdAt)],['approve',plan.sha256],['allow-network','true'],['allow-identities','true'],['json','true']]);
        if(filter.role!==undefined)values.set('role',filter.role);
        if(filter.tenant!==undefined)values.set('tenant',filter.tenant);
        if(filter.identity!==undefined)values.set('identity',filter.identity);
        let stdout='';const code=await matrixCommand('matrix-run',values,root,{stdout:value=>{stdout+=value;},stderr:()=>{}},signal,Date.now,
          async alias=>ctx.current()?await ctx.secrets.get(identityKey(ctx.root,alias)):undefined,ctx.current);
        await resultDialog(ctx,code,stdout);
      });
    }
  }catch{if(ctx.current())await vscode.window.showWarningMessage(l.advancedFailed);}
}
