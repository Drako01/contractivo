import type { Diagnostic } from './openapi-json.ts';
import { compileRootSchema } from '../../core/src/schema-assertion.ts';
import type { SchemaRule } from '../../core/src/schema-assertion.ts';
import type { MetadataResolver } from './local-reference.ts';

export type DeclaredContent = Readonly<{
  request: readonly string[];
  syntheticJsonBody?: SchemaRule;
  syntheticNegative?: true;
  syntheticDelete?: true;
  responses: readonly Readonly<{ status: string; mediaTypes: readonly string[]; requiredHeaders?: readonly string[]; schemaRules?: readonly Readonly<{ media: string; rule: SchemaRule }>[] }>[];
}>;

const MAX_RESPONSES = 32;
const MAX_HEADERS = 32;
const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/u;
const MAX_MEDIA_TYPES = 16;
const EMPTY: readonly string[] = Object.freeze([]);
const mediaType = /^[a-zA-Z0-9!#$&^_.+*-]+\/[a-zA-Z0-9!#$&^_.+*-]+$/u;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pointer(parent: string, key: string): string {
  return parent + '/' + key.replace(/~/gu, '~0').replace(/\//gu, '~1');
}

function contentTypes(value: unknown, location: string, diagnostics: Diagnostic[]): readonly string[] {
  if (value === undefined) return EMPTY;
  if (!record(value)) {
    diagnostics.push({ code: 'INVALID_CONTENT', pointer: location });
    return EMPTY;
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_MEDIA_TYPES) {
    diagnostics.push({ code: 'MEDIA_TYPE_LIMIT', pointer: location });
    return EMPTY;
  }
  const result: string[] = [];
  for (const [name, definition] of entries) {
    if (name.length > 128 || !mediaType.test(name) || !record(definition)) {
      diagnostics.push({ code: 'UNSUPPORTED_MEDIA_TYPE', pointer: location });
      continue;
    }
    result.push(name);
  }
  return Object.freeze(result);
}

function requiredHeaders(value: unknown, location: string, diagnostics: Diagnostic[], resolve: MetadataResolver): readonly string[] {
  if (value === undefined) return EMPTY;
  if (!record(value) || Object.keys(value).length > MAX_HEADERS) {
    diagnostics.push({ code: 'INVALID_RESPONSE_HEADERS', pointer: location });
    return EMPTY;
  }
  const seen = new Set<string>();
  const required: string[] = [];
  for (const [name, raw] of Object.entries(value)) {
    const normalized = name.toLowerCase();
    // OpenAPI explicitly ignores Content-Type in the Response Object headers map.
    if (normalized === 'content-type') continue;
    if (!headerName.test(name) || seen.has(normalized)) {
      diagnostics.push({ code: 'INVALID_RESPONSE_HEADER', pointer: location });
      continue;
    }
    seen.add(normalized);
    const definition = resolve(raw);
    if (!definition.ok || !record(definition.value) ||
        (definition.value.required !== undefined && typeof definition.value.required !== 'boolean')) {
      diagnostics.push({ code: 'INVALID_RESPONSE_HEADER', pointer: pointer(location, name) });
      continue;
    }
    if (definition.value.required === true) required.push(normalized);
  }
  return Object.freeze(required.sort());
}

/** Declared status, media types, required header names and compiled response schema rules. */
export function declaredContent(
  operation: Record<string, unknown>,
  location: string,
  diagnostics: Diagnostic[],
  resolve: MetadataResolver,
  schemaDialect: '3.0' | '3.1' | 'unsupported' = 'unsupported',
  exactIntegerSource = false,
  compileSchema: typeof compileRootSchema = compileRootSchema,
): DeclaredContent {
  let request = EMPTY;
  let syntheticJsonBody: SchemaRule | undefined;
  if (operation.requestBody !== undefined) {
    const body = resolve(operation.requestBody);
    if (!body.ok) diagnostics.push({ code: 'CONTENT_REFERENCE_UNSUPPORTED', pointer: location + '/requestBody' });
    else if (!record(body.value)) diagnostics.push({ code: 'INVALID_REQUEST_BODY', pointer: location + '/requestBody' });
    else {
      request = contentTypes(body.value.content, location + '/requestBody/content', diagnostics);
      if (!request.length && body.value.content === undefined) diagnostics.push({ code: 'INVALID_REQUEST_BODY', pointer: location + '/requestBody' });
      // Deliberate opt-in; never infer mutation permission from examples or ordinary request schemas.
      if (operation['x-contractivo-disposable'] === true && body.value.required === true &&
          Object.keys(body.value).every((key) => ['required','description','content'].includes(key)) &&
          request.length === 1 && request[0] === 'application/json' && record(body.value.content)) {
        const representation = body.value.content['application/json'];
        if (record(representation) && Object.keys(representation).every((key) => ['schema','example','examples'].includes(key)) &&
            record(representation.schema) && representation.schema.type === 'object' &&
            representation.schema.additionalProperties === false) {
          const rule = compileSchema(representation.schema, schemaDialect, exactIntegerSource);
          if (rule.kind !== 'unsupported') syntheticJsonBody = rule;
        }
      }
    }
  }
  const responses: DeclaredContent['responses'][number][] = [];
  const raw = operation.responses;
  if (raw !== undefined) {
    if (!record(raw)) diagnostics.push({ code: 'INVALID_RESPONSES', pointer: location + '/responses' });
    else {
      const entries = Object.entries(raw).filter(([key]) => !key.startsWith('x-'));
      if (entries.length > MAX_RESPONSES) diagnostics.push({ code: 'RESPONSE_LIMIT', pointer: location + '/responses' });
      else for (const [status, rawDefinition] of entries) {
        if (!/^(?:[1-5][0-9]{2}|[1-5]XX|default)$/u.test(status)) {
          diagnostics.push({ code: 'INVALID_RESPONSE', pointer: location + '/responses' });
          continue;
        }
        const at = pointer(location + '/responses', status);
        const definition = resolve(rawDefinition);
        if (!definition.ok) {
          diagnostics.push({ code: 'CONTENT_REFERENCE_UNSUPPORTED', pointer: at });
          continue;
        }
        if (!record(definition.value)) {
          diagnostics.push({ code: 'INVALID_RESPONSE', pointer: at });
          continue;
        }
        const headers = requiredHeaders(definition.value.headers, at + '/headers', diagnostics, resolve);
        const mediaTypes = contentTypes(definition.value.content, at + '/content', diagnostics);
        const schemaRules = record(definition.value.content) ? mediaTypes.flatMap((media) => {
          const entry = (definition.value as Record<string, unknown>).content as Record<string, unknown>;
          const representation = entry[media];
          return record(representation) && Object.hasOwn(representation, 'schema')
            ? [Object.freeze({ media, rule: compileSchema(representation.schema, schemaDialect, exactIntegerSource) })] : [];
        }) : [];
        responses.push(Object.freeze({
          status, mediaTypes,
          ...(schemaRules.length ? { schemaRules: Object.freeze(schemaRules) } : {}),
          ...(headers.length ? { requiredHeaders: headers } : {}),
        }));
      }
    }
  }
  const syntheticDelete = operation['x-contractivo-disposable'] === true && !Object.hasOwn(operation, 'requestBody');
  return Object.freeze({ request, responses: Object.freeze(responses), ...(syntheticJsonBody ? { syntheticJsonBody } : {}),
    ...(syntheticJsonBody&&operation['x-contractivo-negative-test']===true?{syntheticNegative:true as const}:{}),
    ...(syntheticDelete ? { syntheticDelete: true as const } : {}) });
}
