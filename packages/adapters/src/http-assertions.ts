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

import { assertDeclaredMedia } from '../../core/src/media-assertion.ts';
import type { MediaAssertion } from '../../core/src/media-assertion.ts';
import { evaluatePointer } from './response-pointer.ts';
import type { PointerAssertion } from '../../core/src/pointer-assertion.ts';
import { executeLocalPlan } from './local-http.ts';
import { evaluateResponseSchema } from './response-schema.ts';
import type { SchemaAssertion } from '../../core/src/schema-assertion.ts';
import { assertBody } from '../../core/src/manual-body-assertion.ts';
import { assertDeclaredBody } from '../../core/src/body-assertion.ts';
import { assertRequiredHeaders } from '../../core/src/header-assertion.ts';
import type { HeaderAssertion } from '../../core/src/header-assertion.ts';

export async function executeDeclaredAssertions(inventory: Inventory, plan: ExecutionPlan, signal: AbortSignal) {
  let schema: SchemaAssertion | undefined;
  let pointer: PointerAssertion | undefined;
  let media: MediaAssertion | undefined;
  let headers: HeaderAssertion | undefined;
  const evaluateHeaders = (observation: HttpObservation, names?: readonly string[]) => {
    const status = evaluateDeclaredStatus(inventory, plan, observation);
    const declared = inventory.content[plan.request.operationId]?.responses.find(
      (response) => response.status === status.matched,
    )?.requiredHeaders ?? [];
    return assertRequiredHeaders(status, observation, declared, names);
  };
  const evaluateMedia = (observation: HttpObservation, values?: readonly string[]) => {
    const status = evaluateDeclaredStatus(inventory, plan, observation);
    const declared = inventory.content[plan.request.operationId]?.responses.find(
      (response) => response.status === status.matched,
    )?.mediaTypes ?? [];
    return assertDeclaredMedia(status, observation, declared, values);
  };
  const hasSchema = inventory.content[plan.request.operationId]?.responses.some((response) => response.schemaRules?.length);
  const observation = await executeLocalPlan(plan, signal, (observed, values, names) => {
    media = evaluateMedia(observed, values);
    headers = evaluateHeaders(observed, names);
  }, hasSchema || plan.request.pointerExpectation ? (observed, values, body) => {
    if (hasSchema) schema = evaluateResponseSchema(inventory, plan, evaluateDeclaredStatus(inventory, plan, observed), observed, values, body);
    pointer = evaluatePointer(plan.request.pointerExpectation, plan.request.method, observed, values, body);
  } : undefined);
  const assertion = evaluateDeclaredStatus(inventory, plan, observation);
  const declared = inventory.content[plan.request.operationId]?.responses.find(
    (response) => response.status === assertion.matched,
  );
  return Object.freeze({
    observation,
    assertion,
    body: assertDeclaredBody(assertion, observation, plan.request.method, Boolean(declared?.mediaTypes.length)),
    media: media ?? evaluateMedia(observation),
    headers: headers ?? evaluateHeaders(observation),
    schema: schema ?? evaluateResponseSchema(inventory, plan, assertion, observation),
    pointer: pointer ?? evaluatePointer(plan.request.pointerExpectation, plan.request.method, observation),
    manualBody: assertBody(plan.request.bodyExpectation, plan.request.method, observation),
  });
}
