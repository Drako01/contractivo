import type { RequestPreview } from './request-preview.ts';

export type PlanDraft = Readonly<{
  schemaVersion: 1;
  projectId: string;
  environmentId: 'local-test';
  environmentKind: 'disposable';
  baseUrl: string;
  request: RequestPreview;
  runTimeoutMs: number;
  createdAt: number;
  expiresAt: number;
}>;

export type ExecutionPlan = Readonly<PlanDraft & { sha256: string }>;

export const PLAN_TTL_MS = 5 * 60_000;

/** Fixed field order, no ambient values or credentials. */
export function canonicalPlan(draft: PlanDraft): string {
  const r = draft.request;
  return JSON.stringify([
    draft.schemaVersion, draft.projectId, draft.environmentId, draft.environmentKind,
    draft.baseUrl, r.operationId, r.contractSha256, r.method, r.url, r.requestCount,
    r.requestTimeoutMs, r.maxResponseBytes, draft.runTimeoutMs, draft.createdAt, draft.expiresAt, r.bodyExpectation ?? null,
    r.pointerExpectation ? [r.pointerExpectation.pointer, r.pointerExpectation.operator, r.pointerExpectation.operand ?? null] : null,
    ...(r.pointerExpectations === undefined ? [] : [r.pointerExpectations.map((item) => [item.pointer, item.operator, item.operand ?? null])]),
    ...(r.bindings === undefined ? [] : [['bindings', r.bindings.map((item) => [item.in, item.name, item.value, ...(item.serialization === undefined ? [] : [item.serialization]), ...(item.pathStyle === undefined ? [] : [['pathStyle', item.pathStyle]])])]]),
    ...(r.negative === true ? [['negative',true]] : []),
    ...(r.identity === undefined ? [] : [['identity',r.identity.scheme,r.identity.alias]]),
    ...(r.jsonBody === undefined ? [] : [['jsonBody', r.jsonBody]]),
    ...(r.statusExpectation === undefined ? [] : [['status', r.statusExpectation]]),
    ...(r.headerExpectations === undefined ? [] : [['headers', r.headerExpectations.map((item) => [item.name, item.operator, item.value ?? null])]]),
  ]);
}
