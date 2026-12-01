import { isAlias, isMap, isScalar, parseDocument, visit } from 'yaml';
import { canonicalIntegerSource, inventoryOpenApi, MAX_BYTES } from './openapi-json.ts';
import type { Inventory } from './openapi-json.ts';

/** Parse a single local YAML document without alias expansion or custom tags. */
export function parseOpenApiYaml(input: string, strictControlNumbers = false): Readonly<{ root: unknown; exactIntegerSource: boolean }> {
  if (Buffer.byteLength(input, 'utf8') > MAX_BYTES) throw new Error('DOCUMENT_LIMIT');
  const document = parseDocument(input, { schema: 'core', uniqueKeys: true, strict: true });
  if (document.errors.length || document.warnings.length) throw new Error('INVALID_YAML');

  let nodes = 0;
  let exactIntegerSource = true;
  visit(document, {
    Node(_key, node, path) {
      if (++nodes > 100_000 || path.length > 64) throw new Error('DOCUMENT_LIMIT');
      if (isScalar(node) && typeof node.value === 'number') {
        if (strictControlNumbers && (!Number.isSafeInteger(node.value) || String(node.value) !== node.source)) {
          throw new Error('INVALID_CONTROL_YAML');
        }
        if (!canonicalIntegerSource(node.value, node.source)) exactIntegerSource = false;
      }
      if (isAlias(node)) throw new Error('YAML_ALIAS_UNSUPPORTED');
      if (isMap(node)) {
        for (const pair of node.items) {
          if (!isScalar(pair.key) || typeof pair.key.value !== 'string') {
            throw new Error('YAML_NON_STRING_KEY');
          }
          if (['__proto__', 'constructor', 'prototype'].includes(pair.key.value)) {
            throw new Error('UNSAFE_KEY');
          }
        }
      }
    },
  });
  return Object.freeze({ root: document.toJS({ maxAliasCount: 0 }) as unknown, exactIntegerSource });
}

export function importOpenApiYaml(input: string, sourcePath: string): Inventory {
  const { root, exactIntegerSource } = parseOpenApiYaml(input);
  return inventoryOpenApi(root, input, sourcePath, exactIntegerSource);
}
