import { isHeaderExpectations } from '../../core/src/manual-header-assertion.ts';
import { isStatusExpectation } from '../../core/src/manual-status-assertion.ts';
import { createHash } from 'node:crypto';
import { canonicalPlan, PLAN_TTL_MS } from '../../core/src/execution-plan.ts';
import type { ExecutionPlan, PlanDraft } from '../../core/src/execution-plan.ts';
import { isBodyExpectation, validRequestPointerExpectations } from '../../core/src/request-preview.ts';
import type { RequestPreview } from '../../core/src/request-preview.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import type { Inventory } from './openapi-json.ts';
import { availableRequestPreviews, boundRequestPreview } from './request-preview.ts';

function digest(draft: PlanDraft): string {
  return createHash('sha256').update(canonicalPlan(draft), 'utf8').digest('hex');
}

/** Rebuild from the current inventory rather than trusting a supplied preview. No IO. */
export function createExecutionPlan(
  projectId: string, inventory: Inventory, environment: LocalEnvironment,
  preview: RequestPreview, now: number,
): ExecutionPlan {
  if (!/^[a-f0-9]{32}$/u.test(projectId) || projectId.length !== 32 ||
      !Number.isSafeInteger(now) || now < 0 || now > 8_640_000_000_000_000 - PLAN_TTL_MS) {
    throw new Error('INVALID_PLAN_CONTEXT');
  }
  const target = localEnvironment(environment.baseUrl);
  const request = preview.bindings === undefined
    ? availableRequestPreviews(inventory, target,preview.identity).find((item) => item.operationId === preview.operationId)
    : boundRequestPreview(inventory, target, preview.operationId, preview.bindings, preview.jsonBody,preview.identity,preview.negative===true);
  if (!request || request.negative!==preview.negative || (request.negative===true&&(!['400','422'].includes(preview.statusExpectation??'')||!preview.pointerExpectations?.length)) || request.jsonBody !== preview.jsonBody || !isBodyExpectation(preview.bodyExpectation) || !isStatusExpectation(preview.statusExpectation) || !isHeaderExpectations(preview.headerExpectations) || !validRequestPointerExpectations(preview) || request.contractSha256 !== preview.contractSha256 ||
      request.method !== preview.method || request.url !== preview.url ||
      request.requestCount !== preview.requestCount || request.requestTimeoutMs !== preview.requestTimeoutMs ||
      request.maxResponseBytes !== preview.maxResponseBytes) throw new Error('STALE_REQUEST_PREVIEW');
  const draft: PlanDraft = Object.freeze({
    schemaVersion: 1, projectId, environmentId: target.id, environmentKind: target.kind,
    baseUrl: target.baseUrl,
    request: Object.freeze({ ...request, ...(preview.bodyExpectation ? { bodyExpectation: preview.bodyExpectation } : {}),
      ...(preview.statusExpectation !== undefined ? { statusExpectation: preview.statusExpectation } : {}),
      ...(preview.headerExpectations ? { headerExpectations: Object.freeze(preview.headerExpectations.map((item) => Object.freeze({ ...item }))) } : {}),
      ...(preview.pointerExpectation ? { pointerExpectation: Object.freeze({ ...preview.pointerExpectation }) } : {}),
      ...(preview.pointerExpectations ? { pointerExpectations: Object.freeze(preview.pointerExpectations.map((item) => Object.freeze({ ...item }))) } : {}) }),
    runTimeoutMs: target.runTimeoutMs,
    createdAt: now, expiresAt: now + PLAN_TTL_MS,
  });
  return Object.freeze({ ...draft, sha256: digest(draft) });
}

/** Validate the exact reviewed plan against current context and expiry; no authorization implied. */
export function isCurrentPlan(
  plan: ExecutionPlan, projectId: string, inventory: Inventory,
  environment: LocalEnvironment, preview: RequestPreview, now: number,
): boolean {
  if (!Number.isSafeInteger(now) || now < plan.createdAt || now >= plan.expiresAt) return false;
  try {
    const expected = createExecutionPlan(projectId, inventory, environment, preview, plan.createdAt);
    return plan.sha256 === expected.sha256 && canonicalPlan(plan) === canonicalPlan(expected);
  } catch { return false; }
}
