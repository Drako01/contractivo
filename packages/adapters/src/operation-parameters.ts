import type { Diagnostic } from './openapi-json.ts';
import type { MetadataResolver } from './local-reference.ts';
import { MAX_OBJECT_FIELDS, safeBindingName, safeObjectField, safeRequestHeaderName } from '../../core/src/request-bindings.ts';
import type { ArraySerialization, ObjectField, ObjectSerialization, PathStyle, ScalarType } from '../../core/src/request-bindings.ts';
import { compileRootSchema } from '../../core/src/schema-assertion.ts';
import type { SchemaRule } from '../../core/src/schema-assertion.ts';

export type ParameterLocation = 'path' | 'query' | 'header' | 'cookie';
export type DeclaredParameter = Readonly<{
  name: string;
  in: ParameterLocation;
  required: boolean;
  scalarType?: ScalarType;
  arrayItemType?: ScalarType;
  arraySerialization?: ArraySerialization;
  objectFields?: readonly ObjectField[];
  objectSerialization?: ObjectSerialization;
  validationRule?: SchemaRule;
  constrained?: true;
  pathStyle?: PathStyle;
}>;

const locations = new Set<string>(['path', 'query', 'header', 'cookie']);
const MAX_PARAMETERS = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type SerializationMetadata = Pick<DeclaredParameter, 'scalarType' | 'arrayItemType' | 'arraySerialization' | 'objectFields' | 'objectSerialization' | 'validationRule' | 'constrained' | 'pathStyle'>;

function primitiveSchema(value: unknown): ScalarType | undefined {
  if (!isRecord(value)) return undefined;
  // Wire shape must stay explicit and primitive; constraints are compiled separately.
  if (Object.keys(value).some((key) => !['type','title','description','example','examples','minLength','maxLength','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','format','enum','const'].includes(key))) return undefined;
  const type = value.type;
  return type === 'string' || type === 'integer' || type === 'boolean' || type === 'number' ? type : undefined;
}

/** Closed, flat, explicitly typed objects. Reject every unimplemented constraint. */
function objectMetadata(schema: Record<string, unknown>, location: unknown, style: unknown, explode: unknown): SerializationMetadata {
  if (schema.additionalProperties !== false || !isRecord(schema.properties) ||
      Object.keys(schema).some((key) => !['type','properties','required','additionalProperties','minProperties','maxProperties','dependentRequired','title','description','example','examples','enum','const'].includes(key))) return {};
  const entries = Object.entries(schema.properties);
  if (!entries.length || entries.length > MAX_OBJECT_FIELDS) return {};
  const required = schema.required === undefined ? [] : schema.required;
  if (!Array.isArray(required) || required.length > entries.length || new Set(required).size !== required.length ||
      required.some((name) => !safeObjectField(name) || !Object.hasOwn(schema.properties as object, name))) return {};
  const fields: ObjectField[] = [];
  for (const [name, child] of entries) {
    const type = primitiveSchema(child);
    if (!safeObjectField(name) || !type) return {};
    fields.push(Object.freeze({ name, type, required: required.includes(name) }));
  }
  let serialization: ObjectSerialization;
  if ((location === 'path' || location === 'header') && style === 'simple') serialization = explode === true ? 'object-pairs' : 'object-csv';
  else if (location === 'path' && (style === 'label' || style === 'matrix')) serialization = 'object-csv';
  else if (location === 'query' && style === 'form') serialization = explode === false ? 'object-csv' : 'object-form';
  else if (location === 'query' && style === 'deepObject' && explode === true) serialization = 'object-deep';
  else return {};
  return { objectFields: Object.freeze(fields.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)), objectSerialization: serialization };
}

/** Only explicitly supported primitive, homogeneous array or closed object schemas are executable. */
function wireMetadata(raw: Record<string, unknown>): SerializationMetadata {
  if (!safeBindingName(raw.name) || (raw.in !== 'path' && raw.in !== 'query' && raw.in !== 'header') ||
      (raw.in === 'header' && !safeRequestHeaderName(raw.name)) ||
      !isRecord(raw.schema) || Object.hasOwn(raw, 'content') ||
      (raw.style !== undefined && typeof raw.style !== 'string') ||
      (raw.allowReserved !== undefined && raw.allowReserved !== false) ||
      (raw.allowEmptyValue !== undefined && raw.allowEmptyValue !== false) ||
      (raw.explode !== undefined && typeof raw.explode !== 'boolean')) return {};
  if (Object.keys(raw).some((key) => !['name','in','required','schema','description','deprecated','style','explode','allowReserved','allowEmptyValue','example','examples'].includes(key))) return {};
  const style = raw.style ?? (raw.in === 'query' ? 'form' : 'simple');
  const pathStyle: PathStyle | undefined = raw.in === 'path' && (style === 'label' || style === 'matrix')
    ? style === 'label' ? raw.explode === true ? 'label-explode' : 'label' : raw.explode === true ? 'matrix-explode' : 'matrix'
    : undefined;
  const pathMetadata = pathStyle ? { pathStyle } : {};
  const scalar = primitiveSchema(raw.schema);
  if (scalar && (style === (raw.in === 'query' ? 'form' : 'simple') || pathStyle)) return { scalarType: scalar, ...pathMetadata };
  if (raw.schema.type === 'object') {
    const object = objectMetadata(raw.schema, raw.in, style, raw.explode);
    return object.objectFields ? { ...object, ...pathMetadata } : {};
  }
  if (raw.schema.type !== 'array' || Object.keys(raw.schema).some((key) => !['type','items','minItems','maxItems','uniqueItems','contains','minContains','maxContains','title','description','example','examples','enum','const'].includes(key)) || !Object.hasOwn(raw.schema, 'items')) return {};
  const item = primitiveSchema(raw.schema.items);
  if (!item) return {};
  let serialization: ArraySerialization;
  if ((raw.in === 'path' || raw.in === 'header') && (style === 'simple' || pathStyle)) serialization = 'csv';
  else if (raw.in === 'query' && style === 'form') serialization = raw.explode === false ? 'csv' : 'repeat';
  else if (raw.in === 'query' && raw.explode !== true && style === 'spaceDelimited') serialization = 'space';
  else if (raw.in === 'query' && raw.explode !== true && style === 'pipeDelimited') serialization = 'pipe';
  else return {};
  return { arrayItemType: item, arraySerialization: serialization, ...pathMetadata };
}

type ParameterDialect = '3.0' | '3.1' | 'unsupported';

function hasConstraints(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (Object.keys(value).some((key) => !['type','items','properties','required','additionalProperties','title','description','example','examples'].includes(key))) return true;
  return hasConstraints(value.items) || (isRecord(value.properties) && Object.values(value.properties).some(hasConstraints));
}

function serializationMetadata(raw: Record<string, unknown>, dialect: ParameterDialect, exactIntegerSource: boolean): SerializationMetadata {
  const wire = wireMetadata(raw);
  if (!wire.scalarType && !wire.arrayItemType && !wire.objectFields) return {};
  const validationRule = compileRootSchema(raw.schema, dialect, exactIntegerSource);
  if (validationRule.kind === 'unsupported') return {};
  return hasConstraints(raw.schema) ? { ...wire, validationRule, constrained: true } : wire;
}

function readParameters(value: unknown, pointer: string, diagnostics: Diagnostic[], resolve: MetadataResolver,
  dialect: ParameterDialect, exactIntegerSource: boolean) {
  const result = new Map<string, DeclaredParameter>();
  const duplicates = new Set<string>();
  if (value === undefined) return result;
  if (!Array.isArray(value)) {
    diagnostics.push({ code: 'INVALID_PARAMETERS', pointer });
    return result;
  }
  if (value.length > MAX_PARAMETERS) {
    diagnostics.push({ code: 'PARAMETER_LIMIT', pointer });
    return result;
  }
  for (const [index, rawValue] of value.entries()) {
    const location = pointer + '/' + index;
    const resolution = resolve(rawValue);
    if (!resolution.ok) {
      diagnostics.push({ code: 'PARAMETER_REFERENCE_UNSUPPORTED', pointer: location });
      continue;
    }
    const raw = resolution.value;
    if (!isRecord(raw) || typeof raw.name !== 'string' || !raw.name ||
        raw.name.length > 256 || /[\u0000-\u001f\u007f]/u.test(raw.name) ||
        typeof raw.in !== 'string' || !locations.has(raw.in) ||
        (raw.required !== undefined && typeof raw.required !== 'boolean') ||
        (raw.in === 'path' && raw.required !== true)) {
      diagnostics.push({ code: 'INVALID_PARAMETER', pointer: location });
      continue;
    }
    const key = JSON.stringify([raw.in, raw.in === 'header' ? raw.name.toLowerCase() : raw.name]);
    if (result.has(key) || duplicates.has(key)) {
      diagnostics.push({ code: 'DUPLICATE_PARAMETER', pointer: location });
      result.delete(key);
      duplicates.add(key);
      continue;
    }
    const serialization = serializationMetadata(raw, dialect, exactIntegerSource);
    result.set(key, Object.freeze({
      name: raw.name,
      in: raw.in as ParameterLocation,
      required: raw.required === true,
      ...serialization,
    }));
  }
  return result;
}

/** Inventory metadata; only explicitly supported scalar/array serialization is retained. No examples or credentials. */
export function declaredParameters(
  pathParameters: unknown,
  operationParameters: unknown,
  pathPointer: string,
  operationPointer: string,
  diagnostics: Diagnostic[],
  resolve: MetadataResolver,
  dialect: ParameterDialect = 'unsupported',
  exactIntegerSource = false,
): readonly DeclaredParameter[] {
  const before = diagnostics.length;
  const inherited = readParameters(pathParameters, pathPointer + '/parameters', diagnostics, resolve, dialect, exactIntegerSource);
  const own = readParameters(operationParameters, operationPointer + '/parameters', diagnostics, resolve, dialect, exactIntegerSource);
  if (diagnostics.length !== before) return Object.freeze([]);
  for (const [key, parameter] of own) inherited.set(key, parameter);
  if (inherited.size > MAX_PARAMETERS) {
    diagnostics.push({ code: 'PARAMETER_LIMIT', pointer: operationPointer });
    return Object.freeze([]);
  }
  return Object.freeze([...inherited.values()]);
}

/** Check declared path bindings without constructing or executing a request. */
export function inspectPathBindings(
  path: string,
  parameters: readonly DeclaredParameter[],
  pointer: string,
  diagnostics: Diagnostic[],
): void {
  const names = new Set<string>();
  const remainder = path.replace(/\{([^{}\/]+)\}/gu, (_match, name: string) => {
    names.add(name);
    return '';
  });
  if (/[{}]/u.test(remainder)) {
    diagnostics.push({ code: 'INVALID_PATH_TEMPLATE', pointer });
    return;
  }
  const declared = new Set(parameters.filter((parameter) => parameter.in === 'path').map((parameter) => parameter.name));
  if ([...names].some((name) => !declared.has(name))) {
    diagnostics.push({ code: 'PATH_PARAMETER_MISSING', pointer });
  }
  if ([...declared].some((name) => !names.has(name))) {
    diagnostics.push({ code: 'PATH_PARAMETER_UNUSED', pointer });
  }
}
