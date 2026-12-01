import { createHash } from 'node:crypto';
import { resolve, isAbsolute } from 'node:path';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';
import type { Inventory } from '../../adapters/src/openapi-json.ts';
import { availableRequestPreviews, boundRequestPreview } from '../../adapters/src/request-preview.ts';
import { createExecutionPlan } from '../../adapters/src/execution-plan.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import { normalizeBindings } from '../../core/src/request-bindings.ts';
import type { RequestBinding } from '../../core/src/request-bindings.ts';
import { isDisposableMutation, isBodyExpectation, validRequestPointerExpectations } from '../../core/src/request-preview.ts';
import type { RequestPreview, BodyExpectation, RequestMethod } from '../../core/src/request-preview.ts';
import { isStatusExpectation } from '../../core/src/manual-status-assertion.ts';
import { isHeaderExpectations } from '../../core/src/manual-header-assertion.ts';
import type { HeaderExpectation } from '../../core/src/manual-header-assertion.ts';
import { isPointerExpectation } from '../../core/src/pointer-assertion.ts';
import type { PointerExpectation } from '../../core/src/pointer-assertion.ts';
import { validSyntheticJsonBody } from '../../core/src/request-json-body.ts';
import type { TestIdentity } from '../../core/src/test-identity.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';

const MAX_CONFIG_BYTES = 32768;
type Dict = Record<string, unknown>;
export type CliConfig = Readonly<{
  schemaVersion: 1 | 2 | 3; contract: string; baseUrl: string; method: RequestMethod; path: string;
  disposable?: true; jsonBody?: string; negative?: true;
  bindings?: readonly RequestBinding[]; statusExpectation?: string; bodyExpectation?: BodyExpectation;
  headerExpectations?: readonly HeaderExpectation[]; pointerExpectations?: readonly PointerExpectation[];
}>;
export type PreparedConfig = Readonly<{ inventory: Inventory; environment: LocalEnvironment; preview: RequestPreview; projectId: string; configSha256: string }>;

const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
function invalid(): never { throw new Error('INVALID_CLI_CONFIG'); }
function object(raw: unknown): Dict {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  return raw as Dict;
}
export function workspaceRelative(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 512 && !isAbsolute(value) &&
    !/[\\:\u0000-\u001f\u007f]/u.test(value) &&
    value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..' && !part.endsWith(' ') && !part.endsWith('.'));
}
export function parseCliConfig(input: string, allowMutation = false,allowNegative=false): CliConfig {
  let raw: unknown;
  try { raw = parseBoundedControlJson(input, MAX_CONFIG_BYTES); } catch { return invalid(); }
  const item = object(raw);
  const required = ['schemaVersion','contract','baseUrl','method','path'];
  const mutation = isDisposableMutation(item.method),negative=item.schemaVersion===3;
  if(negative&&(!allowNegative||item.negative!==true||!['PUT','PATCH'].includes(String(item.method))||!['400','422'].includes(String(item.statusExpectation))))return invalid();
  const allowed = [...required,'bindings','statusExpectation','bodyExpectation','headerExpectations','pointerExpectations', ...(mutation ? ['disposable','jsonBody',...(negative?['negative']:[])] : [])];
  if (required.some((key) => !Object.hasOwn(item,key)) || Object.keys(item).some((key) => !allowed.includes(key)) ||
      (mutation ? !allowMutation || (!negative&&item.schemaVersion !== 2) || item.disposable !== true ||
        (item.method === 'DELETE' ? item.jsonBody !== undefined : !validSyntheticJsonBody(item.jsonBody)) :
        item.schemaVersion !== 1 || (item.method !== 'GET' && item.method !== 'HEAD')) || !workspaceRelative(item.contract) ||
      typeof item.baseUrl !== 'string' ||
      typeof item.path !== 'string' || !item.path.startsWith('/') || item.path.length > 2048) return invalid();
  let environment: LocalEnvironment;
  try { environment = localEnvironment(item.baseUrl); } catch { return invalid(); }
  const bindings = item.bindings === undefined ? undefined : normalizeBindings(item.bindings);
  if (item.bindings !== undefined && !bindings || !isStatusExpectation(item.statusExpectation) ||
      !isBodyExpectation(item.bodyExpectation) || !isHeaderExpectations(item.headerExpectations)) return invalid();
  let pointerExpectations: readonly PointerExpectation[] | undefined;
  if (item.pointerExpectations !== undefined) {
    if (!Array.isArray(item.pointerExpectations) || item.pointerExpectations.length < 1 || item.pointerExpectations.length > 4 ||
        !item.pointerExpectations.every((entry: unknown) => isPointerExpectation(entry) && entry !== undefined)) return invalid();
    pointerExpectations = Object.freeze(item.pointerExpectations.map((entry: PointerExpectation) => Object.freeze({ ...entry })));
    const keys = pointerExpectations.map((entry) => JSON.stringify([entry.pointer,entry.operator,entry.operand ?? null]));
    if (new Set(keys).size !== keys.length) return invalid();
  }
  return Object.freeze({
    schemaVersion: negative?3:mutation ? 2 : 1, contract: item.contract, baseUrl: environment.baseUrl, method: item.method as RequestMethod, path: item.path,
    ...(mutation ? { disposable: true as const } : {}),...(negative?{negative:true as const}:{}),
    ...(typeof item.jsonBody === 'string' ? {jsonBody:item.jsonBody} : {}),
    ...(bindings === undefined ? {} : { bindings }),
    ...(item.statusExpectation === undefined ? {} : { statusExpectation: item.statusExpectation }),
    ...(item.bodyExpectation === undefined ? {} : { bodyExpectation: item.bodyExpectation }),
    ...(item.headerExpectations === undefined ? {} : { headerExpectations: Object.freeze(item.headerExpectations.map((entry) => Object.freeze({ ...entry }))) }),
    ...(pointerExpectations === undefined ? {} : { pointerExpectations }),
  });
}
export async function prepareCliConfig(root: string, configPath: string, allowMutation = false,identity?:TestIdentity,allowNegative=false): Promise<PreparedConfig> {
  if (!workspaceRelative(configPath) || !configPath.endsWith('.json')) return invalid();
  const source = await readWorkspaceText(root, resolve(root,configPath), MAX_CONFIG_BYTES);
  const config = parseCliConfig(source.text,allowMutation,allowNegative);
  const inventory = await importWorkspaceContract(root,resolve(root,config.contract));
  if (inventory.diagnostics.length) throw new Error('INCOMPLETE_CONTRACT');
  const environment = localEnvironment(config.baseUrl);
  const operation = inventory.operations.find((op) => op.method === config.method && op.path === config.path);
  if (!operation) return invalid();
  const preview = config.bindings === undefined && !isDisposableMutation(config.method)
    ? availableRequestPreviews(inventory,environment,identity).find((candidate) => candidate.operationId === operation.id)
    : boundRequestPreview(inventory,environment,operation.id,config.bindings ?? [],config.jsonBody,identity,config.negative===true);
  if (!preview || preview.method !== config.method) return invalid();
  const configured: RequestPreview = Object.freeze({
    ...preview,
    ...(config.statusExpectation === undefined ? {} : { statusExpectation: config.statusExpectation }),
    ...(config.bodyExpectation === undefined ? {} : { bodyExpectation: config.bodyExpectation }),
    ...(config.headerExpectations === undefined ? {} : { headerExpectations: config.headerExpectations }),
    ...(config.pointerExpectations === undefined ? {} : { pointerExpectations: config.pointerExpectations }),
  });
  if (!validRequestPointerExpectations(configured)) return invalid();
  const configSha256 = digest(source.text);
  // Bind review to the exact config bytes and local root, without exporting a path.
  const projectId = digest(JSON.stringify([root,source.source,configSha256])).slice(0,32);
  return Object.freeze({inventory,environment,preview:configured,projectId,configSha256});
}
export function cliExecutionPlan(prepared: PreparedConfig, createdAt: number): ExecutionPlan {
  return createExecutionPlan(prepared.projectId,prepared.inventory,prepared.environment,prepared.preview,createdAt);
}
export function planReceipt(prepared: PreparedConfig, plan: ExecutionPlan) {
  const r = plan.request;
  return Object.freeze({schemaVersion:1,kind:'cli-plan-review',configSha256:prepared.configSha256,
    contractSha256:r.contractSha256,planSha256:plan.sha256,createdAt:plan.createdAt,expiresAt:plan.expiresAt,
    method:r.method,requestCount:r.requestCount,requestTimeoutMs:r.requestTimeoutMs,maxResponseBytes:r.maxResponseBytes,
    runTimeoutMs:plan.runTimeoutMs,bindingCount:r.bindings?.length ?? 0,manualStatus:r.statusExpectation !== undefined,
    manualBody:r.bodyExpectation !== undefined,manualHeaderCount:r.headerExpectations?.length ?? 0,
    manualPointerCount:r.pointerExpectations?.length ?? 0,review:'Inspect the exact synthetic config and contract before approving. Receipt omits values and destination.'});
}
