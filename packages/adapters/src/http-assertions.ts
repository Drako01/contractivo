import { assertManualHeaders } from '../../core/src/manual-header-assertion.ts';
import type { ManualHeaderAssertion } from '../../core/src/manual-header-assertion.ts';
import { assertManualStatus } from '../../core/src/manual-status-assertion.ts';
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
import type { TestSecretResolver } from '../../core/src/test-identity.ts';
import type { ScenarioCapture } from '../../core/src/scenario.ts';
import { evaluatePointer } from './response-pointer.ts';
import { requestPointerExpectations, validRequestPointerExpectations } from '../../core/src/request-preview.ts';
import type { PointerAssertion } from '../../core/src/pointer-assertion.ts';
import { executeLocalPlan } from './local-http.ts';
import { isCurrentPlan } from './execution-plan.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { evaluateResponseSchema } from './response-schema.ts';
import type { SchemaAssertion } from '../../core/src/schema-assertion.ts';
import { assertBody } from '../../core/src/manual-body-assertion.ts';
import { assertDeclaredBody } from '../../core/src/body-assertion.ts';
import { assertRequiredHeaders } from '../../core/src/header-assertion.ts';
import type { HeaderAssertion } from '../../core/src/header-assertion.ts';

export async function executeDeclaredAssertions(inventory: Inventory, plan: ExecutionPlan, signal: AbortSignal, capture?: Readonly<{rule:ScenarioCapture;accept:(value:string)=>void}>,resolveSecret?:TestSecretResolver, inspectReviewedBody?: (observation:HttpObservation,types:readonly string[],body:Uint8Array)=>void) {
  let schema: SchemaAssertion | undefined;
  let pointers: readonly PointerAssertion[] | undefined;
  const validPointers = validRequestPointerExpectations(plan.request);
  const expectations = validPointers ? requestPointerExpectations(plan.request) : [];
  const evaluatePointers = (observed: HttpObservation, values?: readonly string[], body?: Uint8Array): readonly PointerAssertion[] => Object.freeze(
    expectations.map((expectation) => evaluatePointer(expectation, plan.request.method, observed, values, body)),
  );
  let media: MediaAssertion | undefined;
  let headers: HeaderAssertion | undefined;
  let manualHeaders: readonly ManualHeaderAssertion[] | undefined;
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
  // Revalidate bound plans against the current declared contract before any network IO.
  let current = true;
  if (plan.request.bindings !== undefined||plan.request.identity!==undefined) {
    try { current = isCurrentPlan(plan, plan.projectId, inventory, localEnvironment(plan.baseUrl), plan.request, Date.now()); }
    catch { current = false; }
  }
  const observation: HttpObservation = !current ? Object.freeze({ outcome: 'blocked' }) : await executeLocalPlan(plan, signal, (observed, values, names, selected) => {
    media = evaluateMedia(observed, values);
    headers = evaluateHeaders(observed, names);
    manualHeaders = assertManualHeaders(plan.request.headerExpectations, observed, selected);
  }, hasSchema || expectations.length || capture || inspectReviewedBody ? (observed, values, body) => {
    if (hasSchema) schema = evaluateResponseSchema(inventory, plan, evaluateDeclaredStatus(inventory, plan, observed), observed, values, body);
    pointers = evaluatePointers(observed, values, body);
    inspectReviewedBody?.(observed,values,body);
    if(capture){
      const matched=capture.rule.allowed.filter(candidate=>{
        const operand=capture.rule.type==='string'?JSON.stringify(candidate):candidate;
        return evaluatePointer({pointer:capture.rule.pointer,operator:'equals',operand},plan.request.method,observed,values,body).verdict==='PASS';
      });
      if(matched.length===1)capture.accept(matched[0]);
    }
  } : undefined, inventory,resolveSecret);
  const assertion = evaluateDeclaredStatus(inventory, plan, observation);
  const declared = inventory.content[plan.request.operationId]?.responses.find(
    (response) => response.status === assertion.matched,
  );
  const results = pointers ?? evaluatePointers(observation);
  // Legacy summary never reports PASS when any configured assertion is non-PASS.
  const pointer: PointerAssertion = !validPointers ? Object.freeze({ verdict: 'UNSUPPORTED', reason: 'unsupported' }) :
    results.find((item) => item.verdict === 'FAIL') ?? results.find((item) => item.verdict !== 'PASS') ?? results[0] ??
    evaluatePointer(undefined, plan.request.method, observation);
  return Object.freeze({
    observation,
    assertion,
    body: assertDeclaredBody(assertion, observation, plan.request.method, Boolean(declared?.mediaTypes.length)),
    media: media ?? evaluateMedia(observation),
    headers: headers ?? evaluateHeaders(observation),
    schema: schema ?? evaluateResponseSchema(inventory, plan, assertion, observation),
    pointer,
    pointers: results,
    manualHeaders: manualHeaders ?? assertManualHeaders(plan.request.headerExpectations, observation),
    manualStatus: assertManualStatus(plan.request.statusExpectation, observation),
    manualBody: assertBody(plan.request.bodyExpectation, plan.request.method, observation),
  });
}
