import { validTestIdentity } from '../../core/src/test-identity.ts';
import type { TestIdentity } from '../../core/src/test-identity.ts';
import { isDisposableMutation, staticRequestPreview } from '../../core/src/request-preview.ts';
import type { RequestPreview } from '../../core/src/request-preview.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import type { Inventory } from './openapi-json.ts';
import type { DeclaredParameter } from './operation-parameters.ts';
import type { OperationRef } from '../../core/src/contracts.ts';
import { MAX_BINDINGS, MAX_REQUEST_HEADERS, bindingName, normalizeBindings, serializeBoundTarget } from '../../core/src/request-bindings.ts';
import { validDeclaredParameterValue } from './parameter-validation.ts';
import { validSyntheticJsonBody } from '../../core/src/request-json-body.ts';
import { assertRootSchema } from '../../core/src/schema-assertion.ts';
import type { SchemaRule } from '../../core/src/schema-assertion.ts';

function permitsSecurity(inventory:Inventory,operation:OperationRef,identity?:TestIdentity):boolean{
  const security=inventory.security[operation.id];
  if(identity!==undefined)return validTestIdentity(identity)&&['GET','HEAD'].includes(operation.method)&&security?.complete===true&&security.bearerTestScheme===identity.scheme;
  return !security||(security.complete&&!security.alternatives.some(alternative=>alternative.length>0));
}
/** Only review the initial credential-free, parameter-free subset. No IO. */
export function availableRequestPreviews(inventory: Inventory, environment: LocalEnvironment, identity?:TestIdentity): readonly RequestPreview[] {
  // A partial inventory cannot establish that the selected subset is complete.
  if (inventory.diagnostics.length) return Object.freeze([]);
  const previews: RequestPreview[] = [];
  for (const operation of inventory.operations) {
    if ((inventory.parameters[operation.id]?.length ?? 0) > 0 ||
        (inventory.content[operation.id]?.request.length ?? 0) > 0) continue;
    if(!permitsSecurity(inventory,operation,identity))continue;
    try { previews.push(Object.freeze({...staticRequestPreview(operation, environment),...(identity?{identity:Object.freeze({...identity})}:{})})); }
    catch { /* Unsupported operations remain in the inventory, never in this preview. */ }
  }
  return Object.freeze(previews);
}

export type ParameterizedChoice = Readonly<{ operation: OperationRef; parameters: readonly DeclaredParameter[]; jsonBodyRule?: SchemaRule }>;

/** Reject possible collisions even when an optional field is not currently supplied. */
function uniqueQueryNamespaces(parameters: readonly DeclaredParameter[]): boolean {
  const seen = new Set<string>();
  for (const parameter of parameters) {
    if (parameter.in !== 'query') continue;
    const names = parameter.objectSerialization === 'object-form'
      ? parameter.objectFields?.map((field) => field.name) ?? []
      : parameter.objectSerialization === 'object-deep'
        ? parameter.objectFields?.map((field) => parameter.name + '%5B' + field.name + '%5D') ?? []
        : [parameter.name];
    for (const name of names) {
      if (seen.has(name)) return false;
      seen.add(name);
    }
  }
  return true;
}

export function parameterizedChoices(inventory: Inventory, identity?:TestIdentity): readonly ParameterizedChoice[] {
  if (inventory.diagnostics.length || inventory.source.kind !== 'openapi') return Object.freeze([]);
  const choices: ParameterizedChoice[] = [];
  for (const operation of inventory.operations) {
    const parameters = inventory.parameters[operation.id] ?? [];
    const mutation = isDisposableMutation(operation.method);
    const jsonBodyRule = mutation && operation.method !== 'DELETE' ? inventory.content[operation.id]?.syntheticJsonBody : undefined;
    // Bodyless DELETE is restricted to a declared required path binding for a reviewed synthetic resource.
    const deleteEligible = operation.method === 'DELETE' && inventory.content[operation.id]?.syntheticDelete === true &&
      parameters.some((parameter) => parameter.in === 'path' && parameter.required);
    if ((operation.method !== 'GET' && operation.method !== 'HEAD' && !jsonBodyRule && !deleteEligible) || (!parameters.length && !jsonBodyRule) ||
        parameters.length > MAX_BINDINGS || parameters.filter((parameter) => parameter.in === 'header').length > MAX_REQUEST_HEADERS || parameters.some((parameter) => !parameter.scalarType && !(parameter.arrayItemType && parameter.arraySerialization) &&
          !(parameter.objectFields && parameter.objectSerialization)) || !uniqueQueryNamespaces(parameters) ||
        (!jsonBodyRule && (inventory.content[operation.id]?.request.length ?? 0) > 0)) continue;
    if(!permitsSecurity(inventory,operation,identity))continue;
    const dummy = parameters.filter((parameter) => parameter.in === 'path').map((parameter) =>
      ({ in: parameter.in, name: parameter.name, value: parameter.objectFields ? parameter.objectFields[0].name + ':synthetic' : 'synthetic',
        ...(parameter.objectSerialization || parameter.arraySerialization ? { serialization: parameter.objectSerialization ?? parameter.arraySerialization } : {}),
        ...(parameter.pathStyle ? { pathStyle: parameter.pathStyle } : {}) }));
    if (serializeBoundTarget(operation.path, dummy) === undefined) continue;
    choices.push(Object.freeze({ operation, parameters, ...(jsonBodyRule ? { jsonBodyRule } : {}) }));
  }
  return Object.freeze(choices);
}

export function validDeclaredJsonBody(choice: ParameterizedChoice, raw: unknown): raw is string {
  return !!choice.jsonBodyRule && validSyntheticJsonBody(raw) && assertRootSchema(choice.jsonBodyRule, raw).verdict === 'PASS';
}

/** Rebuild an exact preview from declared parameters and explicitly supplied synthetic values. */
export function boundRequestPreview(inventory: Inventory, environment: LocalEnvironment, operationId: string, raw: unknown, jsonBody?: unknown, identity?:TestIdentity, negative=false): RequestPreview {
  const choice = parameterizedChoices(inventory,identity).find(({ operation }) => operation.id === operationId);
  const bindings = normalizeBindings(raw);
  if (!choice || !bindings) throw new Error('INVALID_REQUEST_BINDINGS');
  if(negative){
    if(identity||!['PUT','PATCH'].includes(choice.operation.method)||!inventory.content[operationId]?.syntheticNegative||
      !choice.jsonBodyRule||!validSyntheticJsonBody(jsonBody)||assertRootSchema(choice.jsonBodyRule,jsonBody).verdict!=='FAIL')throw new Error('INVALID_NEGATIVE_BODY');
  }else if (choice.jsonBodyRule ? !validDeclaredJsonBody(choice, jsonBody) : jsonBody !== undefined) throw new Error('INVALID_REQUEST_JSON_BODY');
  for (const binding of bindings) {
    const declared = choice.parameters.find((parameter) => parameter.in === binding.in && bindingName(binding.in, parameter.name) === binding.name);
    if (!declared || binding.serialization !== (declared.objectSerialization ?? declared.arraySerialization) ||
        binding.pathStyle !== declared.pathStyle ||
        !validDeclaredParameterValue(declared, binding.value)) throw new Error('INVALID_REQUEST_BINDINGS');
  }
  if (choice.parameters.some((parameter) => parameter.required &&
      !bindings.some((binding) => binding.in === parameter.in && binding.name === bindingName(binding.in, parameter.name)))) throw new Error('INVALID_REQUEST_BINDINGS');
  const path = serializeBoundTarget(choice.operation.path, bindings);
  if (path === undefined) throw new Error('INVALID_REQUEST_BINDINGS');
  const operation = choice.operation;
  // Reuse literal preview's target, method and budget checks with a harmless path.
  const method = operation.method;
  if (method !== 'GET' && method !== 'HEAD' && !isDisposableMutation(method)) throw new Error('UNSUPPORTED_PREVIEW_METHOD');
  const base = staticRequestPreview({ ...operation, method: 'GET', path: '/' }, environment);
  return Object.freeze({ ...base, method, url: base.url.slice(0, -1) + path, bindings,
    ...(typeof jsonBody === 'string' ? { jsonBody } : {}),...(identity?{identity:Object.freeze({...identity})}:{}),...(negative?{negative:true as const}:{}) });
}

/** Change only the reviewed bindings of the same current request; assertions remain explicit. */
export function editBoundRequestPreview(inventory: Inventory, environment: LocalEnvironment, previous: RequestPreview, raw: unknown, jsonBody: unknown = previous.jsonBody): RequestPreview {
  if (previous.bindings === undefined || previous.contractSha256 !== inventory.source.sha256) throw new Error('INVALID_REQUEST_BINDINGS');
  const original = boundRequestPreview(inventory, environment, previous.operationId, previous.bindings, previous.jsonBody,previous.identity,previous.negative===true);
  if (original.url !== previous.url || original.method !== previous.method) throw new Error('INVALID_REQUEST_BINDINGS');
  const next = boundRequestPreview(inventory, environment, previous.operationId, raw, jsonBody,previous.identity,previous.negative===true);
  return Object.freeze({ ...previous, ...next });
}
