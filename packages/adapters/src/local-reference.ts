type RecordValue = Record<string, unknown>;

export type ReferenceFailure =
  | 'REFERENCE_EXTERNAL_UNSUPPORTED'
  | 'REFERENCE_INVALID_POINTER'
  | 'REFERENCE_NOT_FOUND'
  | 'REFERENCE_CYCLE'
  | 'REFERENCE_LIMIT'
  | 'REFERENCE_SIBLINGS_UNSUPPORTED';

export type ReferenceResolution =
  | Readonly<{ ok: true; value: unknown }>
  | Readonly<{ ok: false; code: ReferenceFailure }>;

function record(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(code: ReferenceFailure): ReferenceResolution {
  return { ok: false, code };
}

/** Resolve only JSON Pointer fragments within the already-parsed document. */
function lookup(root: unknown, reference: string): ReferenceResolution {
  if (!reference.startsWith('#')) return fail('REFERENCE_EXTERNAL_UNSUPPORTED');
  if (reference.length > 2048) return fail('REFERENCE_LIMIT');
  let fragment: string;
  try {
    fragment = decodeURIComponent(reference.slice(1));
  } catch {
    return fail('REFERENCE_INVALID_POINTER');
  }
  if (fragment === '') return { ok: true, value: root };
  if (!fragment.startsWith('/')) return fail('REFERENCE_INVALID_POINTER');
  const segments = fragment.slice(1).split('/');
  if (segments.length > 64) return fail('REFERENCE_LIMIT');
  let value = root;
  for (const segment of segments) {
    if (/~(?:[^01]|$)/u.test(segment)) return fail('REFERENCE_INVALID_POINTER');
    const key = segment.replace(/~1/gu, '/').replace(/~0/gu, '~');
    if (Array.isArray(value)) {
      if (!/^(0|[1-9]\d*)$/u.test(key)) return fail('REFERENCE_INVALID_POINTER');
      const index = Number(key);
      if (!Number.isSafeInteger(index) || index >= value.length) return fail('REFERENCE_NOT_FOUND');
      value = value[index];
    } else if (record(value) && Object.hasOwn(value, key)) {
      value = value[key];
    } else {
      return fail('REFERENCE_NOT_FOUND');
    }
  }
  return { ok: true, value };
}

/** Follow pure reference chains, not recursive schema graphs or external files. */
export function resolveLocalReference(
  root: unknown,
  reference: unknown,
  onResolved?: (owner: object) => void,
): ReferenceResolution {
  const visited = new Set<object>();
  let next = reference;
  for (let hop = 0; hop < 64; hop++) {
    if (typeof next !== 'string') return fail('REFERENCE_INVALID_POINTER');
    const result = lookup(root, next);
    if (!result.ok) return result;
    const target = result.value;
    if (!record(target) || !Object.hasOwn(target, '$ref')) {
      for (const owner of visited) onResolved?.(owner);
      return result;
    }
    if (visited.has(target)) return fail('REFERENCE_CYCLE');
    visited.add(target);
    if (Object.keys(target).length !== 1) return fail('REFERENCE_SIBLINGS_UNSUPPORTED');
    next = target.$ref;
  }
  return fail('REFERENCE_LIMIT');
}

export type MetadataResolver = (value: unknown) => ReferenceResolution;

/** Resolve a pure Reference Object, tracking consumed references only after a successful chain. */
export function resolveInventoryReference(
  root: unknown,
  value: unknown,
  onResolved: (owner: object) => void,
): ReferenceResolution {
  if (!record(value) || !Object.hasOwn(value, '$ref')) return { ok: true, value };
  if (Object.keys(value).length !== 1) return fail('REFERENCE_SIBLINGS_UNSUPPORTED');
  const result = resolveLocalReference(root, value.$ref, onResolved);
  if (result.ok) onResolved(value);
  return result;
}

/** One hop, only named components.schemas entries in the current OpenAPI resource.
 * Chains and structural recursion are bounded by the schema compiler.
 */
export function resolveSchemaComponent(root: unknown, owner: RecordValue): ReferenceResolution {
  if (Object.keys(owner).length !== 1 || typeof owner.$ref !== 'string') return fail('REFERENCE_SIBLINGS_UNSUPPORTED');
  const reference = owner.$ref;
  if (!reference.startsWith('#')) return fail('REFERENCE_EXTERNAL_UNSUPPORTED');
  if (reference.length > 2048) return fail('REFERENCE_LIMIT');
  let fragment: string;
  try { fragment = decodeURIComponent(reference.slice(1)); }
  catch { return fail('REFERENCE_INVALID_POINTER'); }
  if (!/^\/components\/schemas\/[A-Za-z0-9._-]+$/u.test(fragment)) return fail('REFERENCE_INVALID_POINTER');
  if (!record(root) || !record(root.components) || !record(root.components.schemas)) return fail('REFERENCE_NOT_FOUND');
  return lookup(root, reference);
}
