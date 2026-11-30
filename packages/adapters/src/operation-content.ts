import type { Diagnostic } from './openapi-json.ts';
import type { MetadataResolver } from './local-reference.ts';

export type DeclaredContent = Readonly<{
  request: readonly string[];
  responses: readonly Readonly<{ status: string; mediaTypes: readonly string[] }>[];
}>;

const MAX_RESPONSES = 32;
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

/** Declared status and media types only; no validation, schemas or examples. */
export function declaredContent(
  operation: Record<string, unknown>,
  location: string,
  diagnostics: Diagnostic[],
  resolve: MetadataResolver,
): DeclaredContent {
  let request = EMPTY;
  if (operation.requestBody !== undefined) {
    const body = resolve(operation.requestBody);
    if (!body.ok) diagnostics.push({ code: 'CONTENT_REFERENCE_UNSUPPORTED', pointer: location + '/requestBody' });
    else if (!record(body.value)) diagnostics.push({ code: 'INVALID_REQUEST_BODY', pointer: location + '/requestBody' });
    else request = contentTypes(body.value.content, location + '/requestBody/content', diagnostics);
  }
  const responses: { status: string; mediaTypes: readonly string[] }[] = [];
  const raw = operation.responses;
  if (raw !== undefined) {
    if (!record(raw)) diagnostics.push({ code: 'INVALID_RESPONSES', pointer: location + '/responses' });
    else {
      const entries = Object.entries(raw).filter(([key]) => !key.startsWith('x-'));
      if (entries.length > MAX_RESPONSES) diagnostics.push({ code: 'RESPONSE_LIMIT', pointer: location + '/responses' });
      else for (const [status, rawDefinition] of entries) {
        if (!/^(?:[1-5][0-9]{2}|[1-5]XX|default)$/u.test(status) || !record(definition)) {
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
        responses.push(Object.freeze({ status, mediaTypes: contentTypes(definition.value.content, at + '/content', diagnostics) }));
      }
    }
  }
  return Object.freeze({ request, responses: Object.freeze(responses) });
}
