import type { Diagnostic } from './openapi-json.ts';
import type { MetadataResolver } from './local-reference.ts';

export type ParameterLocation = 'path' | 'query' | 'header' | 'cookie';
export type DeclaredParameter = Readonly<{
  name: string;
  in: ParameterLocation;
  required: boolean;
}>;

const locations = new Set<string>(['path', 'query', 'header', 'cookie']);
const MAX_PARAMETERS = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readParameters(value: unknown, pointer: string, diagnostics: Diagnostic[], resolve: MetadataResolver) {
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
    const key = JSON.stringify([raw.in, raw.name]);
    if (result.has(key) || duplicates.has(key)) {
      diagnostics.push({ code: 'DUPLICATE_PARAMETER', pointer: location });
      result.delete(key);
      duplicates.add(key);
      continue;
    }
    result.set(key, Object.freeze({
      name: raw.name,
      in: raw.in as ParameterLocation,
      required: raw.required === true,
    }));
  }
  return result;
}

/** Inventory only: no schemas, example values, credentials or serialization. */
export function declaredParameters(
  pathParameters: unknown,
  operationParameters: unknown,
  pathPointer: string,
  operationPointer: string,
  diagnostics: Diagnostic[],
  resolve: MetadataResolver,
): readonly DeclaredParameter[] {
  const before = diagnostics.length;
  const inherited = readParameters(pathParameters, pathPointer + '/parameters', diagnostics, resolve);
  const own = readParameters(operationParameters, operationPointer + '/parameters', diagnostics, resolve);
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
