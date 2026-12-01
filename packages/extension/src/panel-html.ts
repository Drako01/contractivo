import { renderAdvancedPanel,isAdvancedAction } from './advanced-panel.ts';
import type { AdvancedAction } from './advanced-panel.ts';
import { renderScenarioSection } from './scenario-panel.ts';
import type { ScenarioSummary } from './scenario-panel.ts';
import { renderEvidenceSection } from './evidence-panel.ts';
import type { EvidenceHistory } from './evidence-history.ts';
import type { ManualHeaderAssertion } from '../../core/src/manual-header-assertion.ts';
import type { ManualStatusAssertion } from '../../core/src/manual-status-assertion.ts';
import type { BodyAssertion } from '../../core/src/body-assertion.ts';
import type { SchemaAssertion } from '../../core/src/schema-assertion.ts';
import type { ManualBodyAssertion } from '../../core/src/manual-body-assertion.ts';
import type { HeaderAssertion } from '../../core/src/header-assertion.ts';
import type { MediaAssertion } from '../../core/src/media-assertion.ts';
import type { StatusAssertion } from '../../core/src/http-assertions.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import type { RequestPreview } from '../../core/src/request-preview.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import type { ImportFailure } from './import-failure.ts';
import type { PointerAssertion } from '../../core/src/pointer-assertion.ts';
import { requestPointerExpectations } from '../../core/src/request-preview.ts';
import { bodyExpectationLabel, pointerExpectationLabel, pointerExpectationsLabel, headerExpectationsLabel } from './labels.ts';
import type { Labels } from './labels.ts';
import type { Inventory } from '../../adapters/src/openapi-json.ts';
import { inventoryPage } from './inventory-page.ts';
import type { InventoryPage } from './inventory-page.ts';

export type PanelState = Readonly<{
  trusted: boolean;
  hasWorkspace: boolean;
  project?: string;
  inventory?: Inventory;
  environment?: LocalEnvironment;
  preview?: RequestPreview;
  plan?: ExecutionPlan;
  approved?: boolean;
  observation?: Readonly<{ hash: string; observation: HttpObservation; assertion?: StatusAssertion; media?: MediaAssertion; headers?: HeaderAssertion; body?: BodyAssertion; manualBody?: ManualBodyAssertion; manualStatus?: ManualStatusAssertion; manualHeaders?: readonly ManualHeaderAssertion[]; schema?: SchemaAssertion; pointer?: PointerAssertion; pointers?: readonly PointerAssertion[] }>;
  scenario?: ScenarioSummary;
  evidence?: ReturnType<EvidenceHistory['view']>;
  importFailed?: ImportFailure;
  manualFailed?: boolean;
  operationPage?: number;
  diagnosticPage?: number;
}>;

type PanelAction = AdvancedAction | 'manage-environments' | 'edit-bindings' | 'configure-headers' | 'configure-status' | 'configure-pointer' | 'configure-body' | 'run-plan' | 'approve-plan' | 'revoke-plan' | 'build-plan' | 'preview-request' | 'configure-environment' | 'clear-environment' | 'select-project' | 'import-contract' | 'add-manual' | 'edit-manual' | 'remove-manual' |
  'previous-operations' | 'next-operations' | 'previous-diagnostics' | 'next-diagnostics' |
  'evidence-baseline' | 'evidence-compare' | 'evidence-clear-baseline' | 'evidence-clear' | 'evidence-export' | 'evidence-import' | 'scenario-review' | 'scenario-import' | 'scenario-export' | 'scenario-clear';

export function panelAction(value: unknown): PanelAction | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const fields = Object.keys(value);
  if (fields.length !== 1 || fields[0] !== 'action') return undefined;
  const action = (value as Record<string, unknown>).action;
  return action === 'edit-bindings' || action === 'configure-headers' || action === 'configure-status' || action === 'configure-pointer' || action === 'configure-body' || action === 'run-plan' || action === 'approve-plan' || action === 'revoke-plan' || action === 'build-plan' || action === 'preview-request' || action === 'manage-environments' || action === 'configure-environment' || action === 'clear-environment' || action === 'select-project' || action === 'import-contract' || action === 'add-manual' || action === 'edit-manual' || action === 'remove-manual' ||
    action === 'previous-operations' || action === 'next-operations' ||
    action === 'previous-diagnostics' || action === 'next-diagnostics' || action === 'evidence-baseline' || action === 'evidence-compare' ||
    action === 'evidence-clear-baseline' || action === 'evidence-clear' || action === 'evidence-export' || action === 'evidence-import' || action === 'scenario-review' || action === 'scenario-import' || action === 'scenario-export' || action === 'scenario-clear' || isAdvancedAction(action) ? action : undefined;
}

export function isProjectSelection(value: unknown): boolean {
  return panelAction(value) === 'select-project';
}

function escape(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function pageNavigation<T>(page: InventoryPage<T>, section: 'operations' | 'diagnostics', labels: Labels): string {
  if (!page.hasPrevious && !page.hasNext) return '';
  const range = labels.pageRange.replace('{start}', String(page.start)).replace('{end}', String(page.end)).replace('{total}', String(page.total));
  const title = section === 'operations' ? labels.operations : labels.diagnostics;
  return '<nav aria-label="' + escape(title) + '"><p>' + escape(range) + '</p>' +
    (page.hasPrevious ? '<button type="button" class="secondary" id="previous-' + section + '">' + escape(labels.previousPage) + '</button> ' : '') +
    (page.hasNext ? '<button type="button" class="secondary" id="next-' + section + '">' + escape(labels.nextPage) + '</button>' : '') + '</nav>';
}

export function renderPanel(nonce: string, labels: Labels, state: PanelState): string {
  if (!/^[a-f0-9]{32}$/u.test(nonce)) throw new Error('INVALID_NONCE');
  const e = escape;
  const selected = state.trusted ? state.project : undefined;
  const inventory = selected ? state.inventory : undefined;
  const environment = selected ? state.environment : undefined;
  const manual = inventory?.source.kind === 'manual';
  const operationPage = inventoryPage(inventory?.operations ?? [], state.operationPage);
  const diagnosticPage = inventoryPage(inventory?.diagnostics ?? [], state.diagnosticPage);
  const title = !state.trusted ? labels.lockedTitle : !state.hasWorkspace
    ? labels.openFolder : selected ? (manual ? labels.manualTitle : inventory ? labels.importedTitle : labels.readyTitle) : labels.selectTitle;
  const hint = !state.trusted ? labels.lockedHint : !state.hasWorkspace
    ? labels.openHint : selected ? (manual ? labels.manualHint : inventory ? labels.importedHint : labels.readyHint) : labels.selectHint;
  const action = state.trusted && state.hasWorkspace
    ? (selected ? '<button type="button" id="import" class="' + (manual ? 'secondary' : '') + '">' + e(inventory ? labels.replaceContract : labels.importContract) + '</button> ' +
      '<button type="button" id="manual" class="' + (manual ? '' : 'secondary') + '">' + e(labels.addManual) + '</button> ' : '') +
      '<button type="button" id="select" class="' + (selected ? 'secondary' : '') + '">' + e(selected ? labels.change : labels.pick) + '</button>' : '';
  const failure = selected && state.importFailed ? '<p role="alert">' + e(labels[state.importFailed]) + ' ' + e(labels.importPreserved) + '</p>' :
    selected && state.manualFailed ? '<p role="alert">' + e(labels.manualFailed) + '</p>' : '';
  const environmentSection = !selected ? '' :
    '<section class="panel" aria-labelledby="environment"><h2 id="environment">' + e(labels.environmentTitle) + '</h2><p>' + e(labels.environmentHint) + '</p>' +
    (environment ? '<dl><div><dt>' + e(labels.environmentTarget) + '</dt><dd>' + e(environment.baseUrl) + '</dd></div><div><dt>' + e(labels.environmentMethods) + '</dt><dd>GET, HEAD · ' + e(labels.environmentMutationMethods) + '</dd></div><div><dt>' + e(labels.environmentBudget) + '</dt><dd>' + environment.maxRequests + '</dd></div></dl>' : '<p>' + e(labels.environmentEmpty) + '</p>') +
    '<button type="button" class="secondary" id="configure-environment">' + e(labels.environmentConfigure) + '</button> ' +
    '<button type="button" class="secondary" id="manage-environments">' + e(labels.profileManage) + '</button> ' +
    (environment ? '<button type="button" class="secondary" id="clear-environment">' + e(labels.environmentClear) + '</button>' : '') + '</section>';
  const preview = selected && inventory && environment ? state.preview : undefined;
  const previewSection = !inventory || !environment ? '' :
    '<section class="panel" aria-labelledby="preview"><h2 id="preview">' + e(labels.previewTitle) + '</h2><p>' + e(labels.previewHint) + '</p>' +
    (preview ? '<dl><div><dt>' + e(labels.method) + '</dt><dd>' + e(preview.method) + '</dd></div><div><dt>URL</dt><dd>' +
      e(preview.bindings === undefined ? preview.url : environment.baseUrl + (inventory.operations.find((operation) => operation.id === preview.operationId)?.path ?? '/') + ' · ' + labels.bindingRedacted) + '</dd></div><div><dt>' + e(labels.environmentBudget) + '</dt><dd>' + preview.requestCount + '</dd></div><div><dt>' +
      e(labels.previewTimeout) + '</dt><dd>' + preview.requestTimeoutMs + ' ms</dd></div><div><dt>' + e(labels.previewBytes) + '</dt><dd>' +
      preview.maxResponseBytes + ' B</dd></div><div><dt>SHA-256</dt><dd>' + e(preview.contractSha256) + '</dd></div><div><dt>' + e(labels.manualBodyExpected) + '</dt><dd>' + e(bodyExpectationLabel(labels, preview.bodyExpectation)) + '</dd></div><div><dt>' + e(labels.manualStatusTitle) + '</dt><dd>' + e(preview.statusExpectation ?? labels.manualBodyNone) + '</dd></div><div><dt>' + e(labels.manualHeadersTitle) + '</dt><dd>' + e(headerExpectationsLabel(labels, preview.headerExpectations)) + '</dd></div><div><dt>' + e(labels.requestHeaderTitle) + '</dt><dd>' + e(preview.bindings?.filter((binding) => binding.in === 'header').map((binding) => binding.name).join(', ') || labels.manualBodyNone) + '</dd></div><div><dt>' + e(labels.requestJsonTitle) + '</dt><dd>' + (preview.jsonBody === undefined ? e(labels.manualBodyNone) : e(labels.requestJsonRedacted) + ' · ' + Buffer.byteLength(preview.jsonBody, 'utf8') + ' B') + '</dd></div><div><dt>' + e(labels.pointerTitle) + '</dt><dd>' + e(pointerExpectationsLabel(labels, preview)) + '</dd></div></dl><button type="button" class="secondary" id="configure-headers">' + e(labels.manualHeadersConfigure) + '</button> <button type="button" class="secondary" id="configure-status">' + e(labels.manualStatusConfigure) + '</button> <button type="button" class="secondary" id="configure-body">' + e(labels.manualBodyConfigure) + '</button> <button type="button" class="secondary" id="configure-pointer">' + e(labels.pointerConfigure) + '</button> ' : '') +
    (preview?.bindings !== undefined ? '<button type="button" class="secondary" id="edit-bindings">' + e(labels.bindingEdit) + '</button> ' : '') +
    '<button type="button" id="preview-request">' + e(labels.previewChoose) + '</button></section>';
  const plan = preview ? state.plan : undefined;
  const planSection = !preview ? '' :
    '<section class="panel" aria-labelledby="plan"><h2 id="plan">' + e(labels.planTitle) + '</h2><p>' + e(labels.planHint) + '</p>' +
    (plan ? '<dl><div><dt>' + e(labels.planHash) + '</dt><dd>' + e(plan.sha256) + '</dd></div><div><dt>' +
      e(labels.planExpires) + '</dt><dd>' + e(new Date(plan.expiresAt).toISOString()) + '</dd></div><div><dt>' +
      e(labels.planRunTimeout) + '</dt><dd>' + plan.runTimeoutMs + ' ms</dd></div><div><dt>' + e(labels.manualBodyExpected) + '</dt><dd>' + e(bodyExpectationLabel(labels, plan.request.bodyExpectation)) + '</dd></div><div><dt>' + e(labels.manualStatusTitle) + '</dt><dd>' + e(plan.request.statusExpectation ?? labels.manualBodyNone) + '</dd></div><div><dt>' + e(labels.manualHeadersTitle) + '</dt><dd>' + e(headerExpectationsLabel(labels, plan.request.headerExpectations)) + '</dd></div><div><dt>' + e(labels.requestHeaderTitle) + '</dt><dd>' + e(plan.request.bindings?.filter((binding) => binding.in === 'header').map((binding) => binding.name).join(', ') || labels.manualBodyNone) + '</dd></div><div><dt>' + e(labels.requestJsonTitle) + '</dt><dd>' + (plan.request.jsonBody === undefined ? e(labels.manualBodyNone) : e(labels.requestJsonRedacted) + ' · ' + Buffer.byteLength(plan.request.jsonBody, 'utf8') + ' B') + '</dd></div><div><dt>' + e(labels.pointerTitle) + '</dt><dd>' + e(pointerExpectationsLabel(labels, plan.request)) + '</dd></div></dl>' : '<p>' + e(labels.planEmpty) + '</p>') +
    (plan ? '<p role="status">' + e(state.approved ? labels.approvalGranted : labels.approvalRequired) + '</p>' +
      (state.approved ? '<button type="button" id="run-plan">' + e(labels.runStart) + '</button> <button type="button" id="revoke-plan" class="secondary">' + e(labels.approvalRevoke) + '</button> ' :
        '<button type="button" id="approve-plan">' + e(labels.approvalReview) + '</button> ') : '') +
    '<button type="button" id="build-plan" class="secondary">' + e(labels.planBuild) + '</button></section>';
  const observed = preview ? state.observation : undefined;
  const result = observed?.observation;
  const outcomeLabels = {
    observed: labels.runObserved, redirect: labels.runRedirect, blocked: labels.runBlocked,
    cancelled: labels.runCancelled, timeout: labels.runTimeout, responseLimit: labels.runLimit,
    encoding: labels.runEncoding, connection: labels.runConnection,
  };
  const observationSection = !observed || !result ? '' :
    '<section class="panel" aria-labelledby="observation"><h2 id="observation">' + e(labels.runResult) + '</h2><p role="status">' +
    e(outcomeLabels[result.outcome]) + '</p><dl><div><dt>' + e(labels.planHash) + '</dt><dd>' + e(observed.hash) + '</dd></div>' +
    ('status' in result ? '<div><dt>HTTP</dt><dd>' + result.status + '</dd></div><div><dt>' + e(labels.runBytes) + '</dt><dd>' +
      result.bytes + ' B</dd></div>' : '') + '</dl><p>' + e(labels.runNoVerdict) + '</p></section>';
  const manualHeaders = observed?.manualHeaders ?? [];
  const manualHeaderReasons = {
    matched: labels.manualHeadersMatched, mismatch: labels.manualHeadersMismatch, ambiguous: labels.manualHeadersAmbiguous,
    notObserved: labels.assertionNotObserved, unsupported: labels.manualHeadersInvalid,
  };
  const manualHeadersSection = !manualHeaders.length ? '' :
    '<section class="panel" aria-labelledby="manual-header-assertions"><h2 id="manual-header-assertions">' + e(labels.manualHeadersTitle) + '</h2>' +
    '<ul class="entries">' + manualHeaders.map((item) => '<li><code>' + e(item.name ?? '—') + '</code> · ' +
      e(item.operator ? labels['header_' + item.operator as keyof Labels] : '—') + ' · <strong>' + e(item.verdict) + '</strong> · ' +
      e(manualHeaderReasons[item.reason]) + '</li>').join('') + '</ul><p>' + e(labels.manualHeadersScope) + '</p></section>';
  const manualStatus = observed?.manualStatus;
  const statusReasons = {
    matched: labels.manualStatusMatched, mismatch: labels.manualStatusMismatch, notObserved: labels.assertionNotObserved,
    noExpectation: labels.manualBodyNone, unsupported: labels.manualStatusInvalid,
  };
  const manualStatusSection = !manualStatus || manualStatus.reason === 'noExpectation' ? '' :
    '<section class="panel" aria-labelledby="manual-status-assertion"><h2 id="manual-status-assertion">' + e(labels.manualStatusTitle) + '</h2>' +
    '<p role="status"><strong>' + e(manualStatus.verdict) + '</strong> · ' + e(statusReasons[manualStatus.reason]) + '</p><dl>' +
    '<div><dt>' + e(labels.manualStatusTitle) + '</dt><dd>' + e(manualStatus.expected ?? '—') + '</dd></div>' +
    (manualStatus.actual !== undefined ? '<div><dt>' + e(labels.assertionActual) + '</dt><dd>' + manualStatus.actual + '</dd></div>' : '') +
    '</dl><p>' + e(labels.manualStatusScope) + '</p></section>';
  const assertion = observed?.assertion;
  const assertionReasons = {
    matched: labels.assertionMatched, undeclared: labels.assertionUndeclared,
    noExpectation: labels.assertionNoExpectation, incompleteContract: labels.assertionIncomplete,
    notObserved: labels.assertionNotObserved,
  };
  const assertionSection = !assertion ? '' :
    '<section class="panel" aria-labelledby="assertion"><h2 id="assertion">' + e(labels.assertionTitle) + '</h2>' +
    '<p role="status"><strong>' + e(assertion.verdict) + '</strong> · ' + e(assertionReasons[assertion.reason]) + '</p><dl>' +
    '<div><dt>' + e(labels.assertionExpected) + '</dt><dd>' + e(assertion.expected.join(', ') || '—') + '</dd></div>' +
    ('actual' in assertion ? '<div><dt>' + e(labels.assertionActual) + '</dt><dd>' + assertion.actual + '</dd></div>' : '') +
    (assertion.matched ? '<div><dt>' + e(labels.assertionRule) + '</dt><dd>' + e(assertion.matched) + '</dd></div>' : '') +
    '</dl><p>' + e(labels.assertionScope) + '</p></section>';
  const media = observed?.media;
  const mediaReasons = {
    matched: labels.mediaMatched, undeclared: labels.mediaUndeclared,
    missing: labels.mediaMissing, ambiguous: labels.mediaAmbiguous,
    notObserved: labels.mediaNotObserved, noExpectation: labels.assertionNoExpectation,
    incompleteContract: labels.assertionIncomplete,
  };
  const mediaSection = !media ? '' :
    '<section class="panel" aria-labelledby="media-assertion"><h2 id="media-assertion">' + e(labels.mediaTitle) + '</h2>' +
    '<p role="status"><strong>' + e(media.verdict) + '</strong> · ' + e(mediaReasons[media.reason]) + '</p><dl>' +
    '<div><dt>' + e(labels.mediaExpected) + '</dt><dd>' + e(media.expected.join(', ') || '—') + '</dd></div></dl><p>' +
    e(labels.mediaScope) + '</p></section>';
  const headers = observed?.headers;
  const headerReasons = {
    matched: labels.headersMatched, missing: labels.headersMissing,
    notObserved: labels.headersNotObserved, noExpectation: labels.headersNoExpectation,
    incompleteContract: labels.assertionIncomplete,
  };
  const headerSection = !headers ? '' :
    '<section class="panel" aria-labelledby="header-assertion"><h2 id="header-assertion">' + e(labels.headersTitle) + '</h2>' +
    '<p role="status"><strong>' + e(headers.verdict) + '</strong> · ' + e(headerReasons[headers.reason]) + '</p><dl>' +
    '<div><dt>' + e(labels.headersExpected) + '</dt><dd>' + e(headers.expected.join(', ') || '—') + '</dd></div>' +
    (headers.missing.length ? '<div><dt>' + e(labels.headersMissing) + '</dt><dd>' + e(headers.missing.join(', ')) + '</dd></div>' : '') +
    '</dl><p>' + e(labels.headersScope) + '</p></section>';
  const body = observed?.body;
  const bodyReasons = {
    present: labels.bodyPresent, empty: labels.bodyEmpty, undeclaredBody: labels.bodyUndeclared,
    optionalBody: labels.bodyOptional, protocolExcluded: labels.bodyExcluded,
    notObserved: labels.mediaNotObserved, noExpectation: labels.assertionNoExpectation,
    incompleteContract: labels.assertionIncomplete,
  };
  const bodySection = !body ? '' :
    '<section class="panel" aria-labelledby="body-assertion"><h2 id="body-assertion">' + e(labels.bodyTitle) + '</h2>' +
    '<p role="status"><strong>' + e(body.verdict) + '</strong> · ' + e(bodyReasons[body.reason]) + '</p><p>' +
    e(labels.bodyScope) + '</p></section>';
  const manualBody = observed?.manualBody;
  const manualBodyReasons = {
    matched: labels.manualBodyMatched, mismatch: labels.manualBodyMismatch, notObserved: labels.manualBodyNotObserved,
    protocolSuppressed: labels.manualBodySuppressed, noExpectation: labels.manualBodyNone, unsupported: labels.assertionIncomplete,
  };
  const manualBodySection = !manualBody ? '' :
    '<section class="panel" aria-labelledby="manual-body-assertion"><h2 id="manual-body-assertion">' + e(labels.manualBodyTitle) + '</h2>' +
    '<p role="status"><strong>' + e(manualBody.verdict) + '</strong> · ' + e(manualBodyReasons[manualBody.reason]) + '</p><dl>' +
    '<div><dt>' + e(labels.manualBodyExpected) + '</dt><dd>' + e(bodyExpectationLabel(labels, manualBody.expected)) + '</dd></div></dl><p>' +
    e(labels.manualBodyScope) + '</p></section>';
  const pointer = observed?.pointer;
  const pointerReasons = {
    matched: labels.pointerMatched, mismatch: labels.pointerMismatch, notObserved: labels.manualBodyNotObserved,
    noExpectation: labels.manualBodyNone, unsupported: labels.schemaUnsupported, invalidJson: labels.schemaInvalidJson,
    ambiguousJson: labels.schemaAmbiguousJson, observationLimit: labels.schemaObservationLimit,
  };
  const pointerResults = observed?.pointers ?? (pointer ? [pointer] : []);
  const reviewedPointers = preview ? requestPointerExpectations(preview) : [];
  const pointerSection = !pointer || pointer.reason === 'noExpectation' ? '' :
    '<section class="panel" aria-labelledby="pointer-assertion"><h2 id="pointer-assertion">' + e(labels.pointerTitle) + '</h2>' +
    '<p role="status"><strong>' + e(pointer.verdict) + '</strong> · ' + e(pointerReasons[pointer.reason]) +
    '</p>' + (pointerResults.length > 1 ? '<ol class="entries">' + pointerResults.map((item, index) =>
      '<li><code>' + e(pointerExpectationLabel(labels, reviewedPointers[index])) + '</code> · <strong>' + e(item.verdict) + '</strong> · ' + e(pointerReasons[item.reason]) + '</li>').join('') + '</ol>' : '') +
    '<p>' + e(labels.pointerScope) + '</p></section>';
  const schema = observed?.schema;
  const schemaReasons = {
    matched: labels.schemaMatched, typeMismatch: labels.schemaMismatch, invalidJson: labels.schemaInvalidJson,
    unsupported: labels.schemaUnsupported, notObserved: labels.mediaNotObserved, noExpectation: labels.schemaNone,
    observationLimit: labels.schemaObservationLimit, ambiguousJson: labels.schemaAmbiguousJson,
  };
  const schemaSection = !schema ? '' :
    '<section class="panel" aria-labelledby="schema-assertion"><h2 id="schema-assertion">' + e(labels.schemaTitle) + '</h2>' +
    '<p role="status"><strong>' + e(schema.verdict) + '</strong> · ' + e(schemaReasons[schema.reason]) + '</p><p>' +
    e(labels.schemaScope) + '</p></section>';
  const details = !inventory ? '' :
    '<section class="panel" aria-labelledby="contract-title"><h2 id="contract-title">' + e(labels.contract) + '</h2><dl><div><dt>' + e(labels.path) + '</dt><dd>' + e(manual ? labels.manualSource : inventory.source.path) +
    '</dd></div><div><dt>' + e(labels.dialect) + '</dt><dd>' + e(manual ? labels.manual : inventory.dialect) + '</dd></div><div><dt>SHA-256</dt><dd>' + e(inventory.source.sha256) + '</dd></div></dl></section>' +
    '<section class="panel" aria-labelledby="operations"><h2 id="operations">' + e(labels.operations) + ' (' + inventory.operations.length + ')</h2>' +
    (inventory.operations.length ? '<ul class="entries">' + operationPage.items.map((operation) => {
      const parameters = inventory.parameters[operation.id] ?? [];
      const summary = parameters.length ? '<details><summary>' + e(labels.parameters) + ' (' + parameters.length + ')</summary><ul>' +
        parameters.slice(0, 10).map((parameter) => '<li><code>' + e(parameter.in) + ' · ' + e(parameter.name) + (parameter.scalarType ? ' · ' + e(parameter.scalarType) : parameter.arrayItemType ? ' · ' + e(parameter.arrayItemType) + '[] · ' + e(parameter.arraySerialization ?? '') : parameter.objectFields ? ' · object · ' + e(parameter.objectSerialization ?? '') + ' · ' + e(parameter.objectFields.map((field) => field.name + ':' + field.type + (field.required ? '*' : '')).join(', ')) : '') + (parameter.pathStyle ? ' · ' + e(parameter.pathStyle) : '') + '</code> — ' +
          e(parameter.required ? labels.required : labels.optional) + (parameter.constrained ? ' · ' + e(labels.bindingConstraintHint) : '') + '</li>').join('') + '</ul>' +
        (parameters.length > 10 ? '<p>' + e(labels.parameterLimit) + '</p>' : '') + '</details>' : '';
      const content = inventory.content[operation.id];
      const contentSummary = content && (content.request.length || content.responses.length) ?
        '<details><summary>' + e(labels.declaredContent) + '</summary>' +
        (content.request.length ? '<p>' + e(labels.requestMediaTypes) + ': <code>' + e(content.request.join(', ')) + '</code></p>' : '') +
        (content.responses.length ? '<p>' + e(labels.declaredResponses) + '</p><ul>' +
          content.responses.map((response) => '<li><strong>' + e(response.status) + '</strong> <code>' +
            e(response.mediaTypes.join(', ')) + '</code>' + (response.requiredHeaders?.length ? '<p>' + e(labels.headersExpected) + ': <code>' + e(response.requiredHeaders.join(', ')) + '</code></p>' : '') + '</li>').join('') + '</ul>' : '') +
        '</details>' : '';
      const security = inventory.security[operation.id];
      const securitySummary = security ? '<details><summary>' + e(labels.declaredSecurity) + '</summary><p>' +
        e(security.source === 'contract' ? labels.securityInherited : labels.securityOwn) + '</p>' +
        (!security.complete ? '<p>' + e(labels.securityIncomplete) + '</p>' :
          !security.alternatives.length ? '<p>' + e(labels.securityNone) + '</p>' :
          '<ol>' + security.alternatives.map((alternative, index) => '<li><strong>' +
            e(labels.securityAlternative) + ' ' + (index + 1) + '</strong>' +
            (!alternative.length ? '<p>' + e(labels.securityAnonymous) + '</p>' : '<ul>' +
              alternative.map((scheme) => '<li><code>' + e(scheme.name) + ' · ' + e(scheme.type) + '</code>' +
                (scheme.scopesOrRoles.length ? '<p>' + e(labels.securityScopes) + ': ' + e(scheme.scopesOrRoles.join(', ')) + '</p>' : '') +
                '</li>').join('') + '</ul>') + '</li>').join('') + '</ol>') + '</details>' : '';
      return '<li><strong>' + e(operation.method) + '</strong> <code>' + e(operation.path) + '</code>' + summary + contentSummary + securitySummary + '</li>';
    }).join('') + '</ul>' : '<p>' + e(labels.emptyOperations) + '</p>') +
    pageNavigation(operationPage, 'operations', labels) +
    (manual && inventory.operations.length ? '<button type="button" id="edit-manual" class="secondary">' + e(labels.editManual) + '</button> ' +
      '<button type="button" id="remove-manual" class="secondary">' + e(labels.removeManual) + '</button>' : '') + '</section>' +
    '<section class="panel" aria-labelledby="diagnostics"><h2 id="diagnostics">' + e(labels.diagnostics) + ' (' + inventory.diagnostics.length + ')</h2>' +
    (inventory.diagnostics.length ? '<ul class="entries">' + diagnosticPage.items.map((diagnostic) => '<li><strong>' + e(diagnostic.code) + '</strong> <code>' + e(diagnostic.pointer) + '</code></li>').join('') + '</ul>' : '<p>' + e(labels.noDiagnostics) + '</p>') +
    pageNavigation(diagnosticPage, 'diagnostics', labels) + '</section>';
  return '<!doctype html><html lang="' + e(labels.lang) + '"><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;nonce-' + nonce + '&apos;; script-src &apos;nonce-' + nonce + '&apos;;">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + e(labels.title) + '</title><style nonce="' + nonce + '">' +
    ':root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);line-height:1.6}main{max-width:1000px;margin:auto;padding:clamp(16px,4vw,40px)}header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}h1{font-size:clamp(24px,4vw,32px);line-height:1.2;margin:0}h2{font-size:20px;margin:0 0 8px}p{margin:0 0 12px;color:var(--vscode-descriptionForeground);overflow-wrap:anywhere}.mark{width:42px;height:42px;flex:none}.tag{border:1px solid var(--vscode-contrastBorder,var(--vscode-widget-border,#777));border-radius:20px;padding:3px 10px;overflow-wrap:anywhere}.hero,.panel{border:1px solid var(--vscode-contrastBorder,var(--vscode-widget-border,#777));border-radius:12px;padding:clamp(16px,3vw,28px);margin-bottom:20px}.hero{background:var(--vscode-sideBar-background,var(--vscode-editor-background));border-inline-start:4px solid var(--vscode-focusBorder)}.eyebrow{font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--vscode-foreground)}button{font:inherit;min-height:44px;max-width:100%;padding:8px 16px;border:1px solid var(--vscode-contrastBorder,transparent);border-radius:6px;color:var(--vscode-button-foreground);background:var(--vscode-button-background);cursor:pointer;white-space:normal}button:hover{background:var(--vscode-button-hoverBackground)}button:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:3px}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:16px;margin:0}dt{color:var(--vscode-descriptionForeground);font-size:12px}dd{margin:0;overflow-wrap:anywhere;font-weight:600}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}.grid .panel{margin:0}.grid p{margin:0}.secondary{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}.secondary:hover{background:var(--vscode-button-secondaryHoverBackground)}.entries{list-style:none;margin:0;padding:0}.entries li{padding:8px 0;border-bottom:1px solid var(--vscode-widget-border,#777);overflow-wrap:anywhere}.entries code{white-space:normal}button{margin-bottom:6px}.jump{display:inline-block;color:var(--vscode-textLink-foreground);padding:8px;min-height:36px}.jump:focus-visible{outline:2px solid var(--vscode-focusBorder)}footer{margin-top:24px;color:var(--vscode-descriptionForeground)}' +
    '</style></head><body><main><header><svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><rect x="2" y="2" width="96" height="96" rx="22" fill="#14212D"/><path d="M37 23L20 50L37 77M63 23L80 50L63 77" fill="none" stroke="#36D4C4" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 50L46 60L66 40" fill="none" stroke="#A594FF" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><h1>Contractivo</h1><span class="tag">' + e(selected ?? labels.none) + '</span></header>' +
    '<nav aria-label="'+e(labels.navigation)+'" class="panel">'+[['overview',labels.overview],...(selected?[['environment',labels.environmentTitle],...(inventory?[['contract-title',labels.contract]]:[]),...(preview?[['plan',labels.planTitle]]:[]),['scenario-title',labels.scenarioTitle],['advanced-title',labels.advancedTitle],['evidence-title',labels.evidenceTitle]]:[])].map(([id,name])=>'<a class="jump" href="#'+id+'">'+e(name)+'</a>').join(' ')+'</nav>' +
    '<section class="hero" aria-labelledby="next"><p class="eyebrow">' + e(labels.eyebrow) + '</p><h2 id="next">' + e(title) + '</h2><p>' + e(hint) + '</p>' + failure + action + '</section>' +
    '<section class="panel" aria-labelledby="overview"><h2 id="overview">' + e(labels.overview) + '</h2><dl><div><dt>' + e(labels.project) + '</dt><dd>' + e(selected ?? labels.none) + '</dd></div><div><dt>' + e(labels.trust) + '</dt><dd>' + e(state.trusted ? labels.trusted : labels.restricted) + '</dd></div></dl></section>' +
    (!inventory?'<section class="panel"><h2>'+e(labels.gettingStarted)+'</h2><p>'+e(labels.gettingStartedHint)+'</p></section>':'') + environmentSection + previewSection + planSection + observationSection + assertionSection + manualStatusSection + mediaSection + headerSection + manualHeadersSection + bodySection + manualBodySection + schemaSection + pointerSection + (selected ? renderScenarioSection(labels,state.scenario,e) + renderAdvancedPanel(labels,e) + renderEvidenceSection(labels, state.evidence, e) : '') + details + '<div class="grid"><section class="panel"><h2>' + e(labels.privacy) + '</h2><p>' + e(labels.privacyHint) + '</p></section><section class="panel"><h2>' + e(labels.scope) + '</h2><p>' + e(labels.scopeHint) + '</p></section></div><footer>ArmoTuSitio · Contractivo</footer></main>' +
    '<script nonce="' + nonce + '">const api=acquireVsCodeApi();document.getElementById("select")?.addEventListener("click",()=>api.postMessage({action:"select-project"}));document.getElementById("import")?.addEventListener("click",()=>api.postMessage({action:"import-contract"}));document.getElementById("manual")?.addEventListener("click",()=>api.postMessage({action:"add-manual"}));document.getElementById("edit-manual")?.addEventListener("click",()=>api.postMessage({action:"edit-manual"}));document.getElementById("remove-manual")?.addEventListener("click",()=>api.postMessage({action:"remove-manual"}));for(const action of ["edit-bindings","configure-headers","configure-status","configure-pointer","configure-body","run-plan","approve-plan","revoke-plan","build-plan","preview-request","configure-environment","manage-environments","clear-environment","previous-operations","next-operations","previous-diagnostics","next-diagnostics","evidence-baseline","evidence-compare","evidence-clear-baseline","evidence-clear","evidence-export","evidence-import","scenario-review","scenario-import","scenario-export","scenario-clear","fixture-review","matrix-review","identity-manage","catalog-manage","pagination-review","collection-import","consumer-check","consumer-review","negative-generate","evidence-exchange"]){document.getElementById(action)?.addEventListener("click",()=>api.postMessage({action}));}</script></body></html>';
}
