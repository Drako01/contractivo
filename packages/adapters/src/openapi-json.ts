import { createHash } from 'node:crypto';
import { HTTP_METHODS, operationRef } from '../../core/src/contracts.ts';
import type { ContractSource, OperationRef } from '../../core/src/contracts.ts';
import { resolveLocalReference, resolveInventoryReference, resolveSchemaComponent } from './local-reference.ts';
import { compileRootSchema } from '../../core/src/schema-assertion.ts';
import { declaredParameters, inspectPathBindings } from './operation-parameters.ts';
import type { DeclaredParameter } from './operation-parameters.ts';
import { declaredContent } from './operation-content.ts';
import type { DeclaredContent } from './operation-content.ts';
import { declaredSecurity } from './operation-security.ts';
import type { DeclaredSecurity } from './operation-security.ts';

type RecordValue = Record<string, unknown>;
export type Diagnostic = Readonly<{ code: string; pointer: string }>;
export type Inventory = Readonly<{
  source: ContractSource;
  dialect: '3.0' | '3.1' | 'manual';
  operations: readonly OperationRef[];
  diagnostics: readonly Diagnostic[];
  parameters: Readonly<Record<string, readonly DeclaredParameter[]>>;
  content: Readonly<Record<string, DeclaredContent>>;
  security: Readonly<Partial<Record<string, DeclaredSecurity>>>;
}>;

export const MAX_BYTES = 1024 * 1024;
const MAX_NODES = 100_000;
const MAX_DEPTH = 64;
const MAX_OPERATIONS = 5000;

function record(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pointer(parent: string, key: string): string {
  return parent + '/' + key.replace(/~/gu, '~0').replace(/\//gu, '~1');
}

function inspect(root: unknown, referenceOwners: Map<string, object>): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const stack = [{ value: root, path: '', depth: 0 }];
  let count = 0;
  let references = 0;
  while (stack.length) {
    const { value, path, depth } = stack.pop()!;
    if (++count > MAX_NODES || depth > MAX_DEPTH) throw new Error('DOCUMENT_LIMIT');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('INVALID_NUMBER');
    if (value === null || typeof value !== 'object') continue;
    for (const [key, child] of Object.entries(value)) {
      const location = pointer(path, key);
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        throw new Error('UNSAFE_KEY');
      }
      if (key === '$ref') {
        if (++references > 1000) throw new Error('REFERENCE_LIMIT');
        const resolution = resolveLocalReference(root, child);
        if (!resolution.ok) {
          diagnostics.push({ code: resolution.code, pointer: location });
        } else if (!/^\/paths\/[^/]+$/u.test(path)) {
          referenceOwners.set(location, value);
          diagnostics.push({ code: 'REFERENCE_NOT_EXPANDED', pointer: location });
        }
      }
      stack.push({ value: child, path: location, depth: depth + 1 });
    }
  }
  return diagnostics;
}

/** JSON.parse accepts duplicate keys; reject ambiguous declarations before normalization.
 * Run only on syntactically valid JSON so strings followed by a colon are object keys.
 */
function rejectDuplicateJsonKeys(input: string): void {
  const scopes: (Set<string> | null)[] = [];
  const tokens = /"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/gu;
  for (const match of input.matchAll(tokens)) {
    const token = match[0];
    if (token === '{' || token === '[') {
      if (scopes.length > MAX_DEPTH) throw new Error('DOCUMENT_LIMIT');
      scopes.push(token === '{' ? new Set<string>() : null);
    } else if (token === '}' || token === ']') {
      scopes.pop();
    } else {
      const keys = scopes.at(-1);
      if (!keys) continue;
      let end = match.index + token.length;
      while (/[ \t\r\n]/u.test(input.charAt(end)) && end < input.length) end++;
      if (input.charAt(end) !== ':') continue;
      const key = JSON.parse(token) as string;
      if (keys.has(key)) throw new Error('DUPLICATE_JSON_KEY');
      keys.add(key);
    }
  }
}

/** A rounded safe integer must not be mistaken for an exact schema literal. */
export function canonicalIntegerSource(value: number, source: string | undefined): boolean {
  return !Number.isSafeInteger(value) || source === String(value) || (value === 0 && source === '-0');
}

/** Local JSON inventory and bounded response-schema compilation; no network. */
export function importOpenApiJson(input: string, sourcePath: string): Inventory {
  if (Buffer.byteLength(input, 'utf8') > MAX_BYTES) throw new Error('DOCUMENT_LIMIT');
  let root: unknown;
  try {
    root = JSON.parse(input);
  } catch {
    throw new Error('INVALID_JSON');
  }
  rejectDuplicateJsonKeys(input);
  const tokens = input.matchAll(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/gu);
  let exactIntegerSource = true;
  for (const [token] of tokens) {
    if (!token.startsWith('"') && !canonicalIntegerSource(Number(token), token)) { exactIntegerSource = false; break; }
  }
  return inventoryOpenApi(root, input, sourcePath, exactIntegerSource);
}

/** Normalize a bounded, parsed local document; internal metadata and response-schema references. */
export function inventoryOpenApi(root: unknown, input: string, sourcePath: string, exactIntegerSource = false): Inventory {
  if (Buffer.byteLength(input, 'utf8') > MAX_BYTES) throw new Error('DOCUMENT_LIMIT');
  const referenceOwners = new Map<string, object>();
  const diagnostics = inspect(root, referenceOwners);
  const expanded = new Set<object>();
  const resolveMetadata = (value: unknown) => resolveInventoryReference(root, value, (owner) => { expanded.add(owner); });
  const compileSchema: typeof compileRootSchema = (raw, dialect, exact) => {
    const consumed = new Set<object>();
    const rule = compileRootSchema(raw, dialect, exact, (owner) => {
      const result = resolveSchemaComponent(root, owner);
      if (!result.ok) return undefined;
      consumed.add(owner);
      return result.value;
    });
    // Do not hide unresolved diagnostics if any part of this schema is unsupported.
    if (rule.kind !== 'unsupported') for (const owner of consumed) expanded.add(owner);
    return rule;
  };
  if (!record(root) || typeof root.openapi !== 'string') throw new Error('INVALID_OPENAPI');
  const match = /^3\.(0|1)\.\d+$/u.exec(root.openapi);
  if (!match) throw new Error('UNSUPPORTED_DIALECT');
  if (!record(root.paths)) throw new Error('INVALID_PATHS');
  const source: ContractSource = Object.freeze({
    kind: 'openapi',
    path: sourcePath,
    sha256: createHash('sha256').update(input, 'utf8').digest('hex'),
  });
  operationRef('GET', '/', source);
  const operations: OperationRef[] = [];
  const parameters: Record<string, readonly DeclaredParameter[]> = Object.create(null);
  const content: Record<string, DeclaredContent> = Object.create(null);
  const security: Partial<Record<string, DeclaredSecurity>> = Object.create(null);
  const dialect = match[1] === '0' ? '3.0' : '3.1';
  const inheritedSecurity = Object.hasOwn(root, 'security')
    ? declaredSecurity(root.security, root.components, dialect, 'contract', '/security', diagnostics, resolveMetadata)
    : undefined;
  for (const [path, rawItem] of Object.entries(root.paths)) {
    let item: unknown = rawItem;
    if (path.startsWith('x-')) continue;
    const location = pointer('/paths', path);
    if (!record(item)) {
      diagnostics.push({ code: 'INVALID_PATH_ITEM', pointer: location });
      continue;
    }
    if (Object.hasOwn(item, '$ref')) {
      if (Object.keys(item).length !== 1) {
        diagnostics.push({ code: 'REFERENCE_SIBLINGS_UNSUPPORTED', pointer: location });
        continue;
      }
      const resolution = resolveMetadata(item);
      if (!resolution.ok) continue;
      if (!record(resolution.value)) {
        diagnostics.push({ code: 'INVALID_PATH_ITEM', pointer: location });
        continue;
      }
      item = resolution.value;
    }
    if (!record(item)) continue;
    for (const method of HTTP_METHODS) {
      const key = method.toLowerCase();
      if (!Object.hasOwn(item, key)) continue;
      const rawOperation = item[key];
      if (!record(rawOperation)) {
        diagnostics.push({ code: 'INVALID_OPERATION', pointer: pointer(location, key) });
        continue;
      }
      let operation: OperationRef;
      try {
        operation = operationRef(method, path, source);
      } catch {
        diagnostics.push({ code: 'INVALID_OPERATION_PATH', pointer: location });
        continue;
      }
      if (operations.length >= MAX_OPERATIONS) throw new Error('OPERATION_LIMIT');
      operations.push(operation);
      const beforeParameters = diagnostics.length;
      parameters[operation.id] = declaredParameters(item.parameters, rawOperation.parameters, location, pointer(location, key), diagnostics, resolveMetadata,
        dialect === '3.1' && root.jsonSchemaDialect !== undefined ? 'unsupported' : dialect, exactIntegerSource);
      if (diagnostics.length === beforeParameters) {
        inspectPathBindings(path, parameters[operation.id], pointer(location, key), diagnostics);
      }
      content[operation.id] = declaredContent(rawOperation, pointer(location, key), diagnostics, resolveMetadata,
        dialect === '3.1' && root.jsonSchemaDialect !== undefined ? 'unsupported' : dialect, exactIntegerSource, compileSchema);
      const operationSecurity = Object.hasOwn(rawOperation, 'security')
        ? declaredSecurity(rawOperation.security, root.components, dialect, 'operation', pointer(location, key) + '/security', diagnostics, resolveMetadata)
        : inheritedSecurity;
      if (operationSecurity) {
        let bearerTestScheme:string|undefined;
        if(rawOperation['x-contractivo-auth-test']===true&&operationSecurity.complete&&operationSecurity.alternatives.length===1&&operationSecurity.alternatives[0].length===1){
          const scheme=operationSecurity.alternatives[0][0];
          const definitions=record(root.components)&&record(root.components.securitySchemes)?root.components.securitySchemes:undefined;
          const definition=resolveMetadata(definitions&&Object.hasOwn(definitions,scheme.name)?definitions[scheme.name]:undefined);
          if(scheme.type==='http'&&!scheme.scopesOrRoles.length&&definition.ok&&record(definition.value)&&
             typeof definition.value.scheme==='string'&&definition.value.scheme.toLowerCase()==='bearer')bearerTestScheme=scheme.name;
        }
        security[operation.id] = bearerTestScheme?Object.freeze({...operationSecurity,bearerTestScheme}):operationSecurity;
      }
    }
  }
  return Object.freeze({
    source,
    dialect,
    operations: Object.freeze(operations),
    parameters: Object.freeze(parameters),
    content: Object.freeze(content),
    security: Object.freeze(security),
    diagnostics: Object.freeze(diagnostics.filter((item) => {
      const owner = referenceOwners.get(item.pointer);
      return item.code !== 'REFERENCE_NOT_EXPANDED' || !owner || !expanded.has(owner);
    }).map((item) => Object.freeze(item))),
  });
}
