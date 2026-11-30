import { assertDeclaredStatus } from '../../core/src/http-assertions.ts';
import type { StatusAssertion } from '../../core/src/http-assertions.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import type { Inventory } from './openapi-json.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';

/** Derive assertions from the same contract snapshot bound to the reviewed plan. */
export function evaluateDeclaredStatus(inventory: Inventory, plan: ExecutionPlan, observation: HttpObservation): StatusAssertion {
  const operation = inventory.operations.find((item) => item.id === plan.request.operationId);
  const complete = inventory.diagnostics.length === 0 &&
    inventory.source.sha256 === plan.request.contractSha256 &&
    operation !== undefined && operation.source.sha256 === plan.request.contractSha256 &&
    operation.method === plan.request.method;
  const declared = complete ? inventory.content[plan.request.operationId]?.responses.map((item) => item.status) ?? [] : [];
  return assertDeclaredStatus(observation, declared, complete);
}
