import { staticRequestPreview } from '../../core/src/request-preview.ts';
import type { RequestPreview } from '../../core/src/request-preview.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import type { Inventory } from './openapi-json.ts';
import type { DeclaredParameter } from './operation-parameters.ts';
import type { OperationRef } from '../../core/src/contracts.ts';
import { MAX_BINDINGS, arrayBindingValues, normalizeBindings, serializeBoundTarget, validBindingValue, validObjectBinding } from '../../core/src/request-bindings.ts';

/** Only review the initial credential-free, parameter-free subset. No IO. */
export function availableRequestPreviews(inventory: Inventory, environment: LocalEnvironment): readonly RequestPreview[] {
  // A partial inventory cannot establish that the selected subset is complete.
  if (inventory.diagnostics.length) return Object.freeze([]);
  const previews: RequestPreview[] = [];
  for (const operation of inventory.operations) {
    if ((inventory.parameters[operation.id]?.length ?? 0) > 0 ||
        (inventory.content[operation.id]?.request.length ?? 0) > 0) continue;
    const security = inventory.security[operation.id];
    if (security && (!security.complete || security.alternatives.some((alternative) => alternative.length > 0))) continue;
    try { previews.push(staticRequestPreview(operation, environment)); }
    catch { /* Unsupported operations remain in the inventory, never in this preview. */ }
  }
  return Object.freeze(previews);
}

export type ParameterizedChoice = Readonly<{ operation: OperationRef; parameters: readonly DeclaredParameter[] }>;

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

export function parameterizedChoices(inventory: Inventory): readonly ParameterizedChoice[] {
  if (inventory.diagnostics.length || inventory.source.kind !== 'openapi') return Object.freeze([]);
  const choices: ParameterizedChoice[] = [];
  for (const operation of inventory.operations) {
    const parameters = inventory.parameters[operation.id] ?? [];
    if ((operation.method !== 'GET' && operation.method !== 'HEAD') || !parameters.length ||
        parameters.length > MAX_BINDINGS || parameters.some((parameter) => !parameter.scalarType && !(parameter.arrayItemType && parameter.arraySerialization) &&
          !(parameter.objectFields && parameter.objectSerialization)) || !uniqueQueryNamespaces(parameters) ||
        (inventory.content[operation.id]?.request.length ?? 0) > 0) continue;
    const security = inventory.security[operation.id];
    if (security && (!security.complete || security.alternatives.some((alternative) => alternative.length > 0))) continue;
    const dummy = parameters.filter((parameter) => parameter.in === 'path').map((parameter) =>
      ({ in: parameter.in, name: parameter.name, value: parameter.objectFields ? parameter.objectFields[0].name + ':synthetic' : 'synthetic',
        ...(parameter.objectSerialization || parameter.arraySerialization ? { serialization: parameter.objectSerialization ?? parameter.arraySerialization } : {}) }));
    if (serializeBoundTarget(operation.path, dummy) === undefined) continue;
    choices.push(Object.freeze({ operation, parameters }));
  }
  return Object.freeze(choices);
}

/** Rebuild an exact preview from declared parameters and explicitly supplied synthetic values. */
export function boundRequestPreview(inventory: Inventory, environment: LocalEnvironment, operationId: string, raw: unknown): RequestPreview {
  const choice = parameterizedChoices(inventory).find(({ operation }) => operation.id === operationId);
  const bindings = normalizeBindings(raw);
  if (!choice || !bindings) throw new Error('INVALID_REQUEST_BINDINGS');
  for (const binding of bindings) {
    const declared = choice.parameters.find((parameter) => parameter.in === binding.in && parameter.name === binding.name);
    const valid = declared?.scalarType
      ? binding.serialization === undefined && validBindingValue(declared.scalarType, binding.value)
      : declared?.objectFields && declared.objectSerialization
        ? binding.serialization === declared.objectSerialization && validObjectBinding(declared.objectFields, binding.value)
        : declared?.arrayItemType && declared.arraySerialization !== undefined &&
        binding.serialization === declared.arraySerialization && arrayBindingValues(declared.arrayItemType, binding.value) !== undefined;
    if (!valid) throw new Error('INVALID_REQUEST_BINDINGS');
  }
  if (choice.parameters.some((parameter) => parameter.required &&
      !bindings.some((binding) => binding.in === parameter.in && binding.name === parameter.name))) throw new Error('INVALID_REQUEST_BINDINGS');
  const path = serializeBoundTarget(choice.operation.path, bindings);
  if (path === undefined) throw new Error('INVALID_REQUEST_BINDINGS');
  const operation = choice.operation;
  // Reuse literal preview's target, method and budget checks with a harmless path.
  const base = staticRequestPreview({ ...operation, path: '/' }, environment);
  return Object.freeze({ ...base, url: base.url.slice(0, -1) + path, bindings });
}

/** Change only the reviewed bindings of the same current request; assertions remain explicit. */
export function editBoundRequestPreview(inventory: Inventory, environment: LocalEnvironment, previous: RequestPreview, raw: unknown): RequestPreview {
  if (previous.bindings === undefined || previous.contractSha256 !== inventory.source.sha256) throw new Error('INVALID_REQUEST_BINDINGS');
  const original = boundRequestPreview(inventory, environment, previous.operationId, previous.bindings);
  if (original.url !== previous.url || original.method !== previous.method) throw new Error('INVALID_REQUEST_BINDINGS');
  const next = boundRequestPreview(inventory, environment, previous.operationId, raw);
  return Object.freeze({ ...previous, ...next });
}
