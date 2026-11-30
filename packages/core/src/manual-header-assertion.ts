import type { Verdict } from './contracts.ts';
import type { HttpObservation } from './http-observation.ts';

/** Restrict explicit inspection to protocol metadata, never credential-bearing headers. */
export const assertionHeaders = [
  'accept-ranges', 'allow', 'cache-control', 'content-encoding', 'content-language',
  'content-length', 'content-type', 'referrer-policy', 'retry-after',
  'strict-transport-security', 'vary', 'x-content-type-options', 'x-frame-options',
] as const;
export const headerOperators = ['exists', 'absent', 'equals', 'mediaType'] as const;
export const MAX_HEADER_EXPECTATIONS = 4;
export type HeaderName = (typeof assertionHeaders)[number];
export type HeaderOperator = (typeof headerOperators)[number];
export type HeaderExpectation = Readonly<{ name: HeaderName; operator: HeaderOperator; value?: string }>;

const mediaToken = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu;
function concreteMedia(value: string): boolean {
  return value.length <= 128 && mediaToken.test(value) && !/\s/u.test(value);
}

export function validHeaderExpectation(value: unknown): value is HeaderExpectation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  if (!Object.hasOwn(item, 'name') || !Object.hasOwn(item, 'operator') ||
      typeof item.name !== 'string' || !(assertionHeaders as readonly string[]).includes(item.name) ||
      typeof item.operator !== 'string' || !(headerOperators as readonly string[]).includes(item.operator)) return false;
  const literal = item.operator === 'equals' || item.operator === 'mediaType';
  if (Object.keys(item).length !== (literal ? 3 : 2) || Object.hasOwn(item, 'value') !== literal) return false;
  if (!literal) return true;
  if (typeof item.value !== 'string' || item.value.length > 256 || !item.value.length ||
      !/^[\x20-\x7e]+$/u.test(item.value) || item.value.trim() !== item.value) return false;
  return item.operator !== 'mediaType' || (item.name === 'content-type' && concreteMedia(item.value));
}

export function isHeaderExpectations(value: unknown): value is readonly HeaderExpectation[] | undefined {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_HEADER_EXPECTATIONS) return false;
  const names = new Set<string>();
  for (const entry of value) {
    const item: unknown = entry;
    if (!validHeaderExpectation(item) || names.has(item.name)) return false;
    names.add(item.name);
  }
  return true;
}

export type ManualHeaderAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'mismatch' | 'ambiguous' | 'notObserved' | 'unsupported';
  name?: HeaderName;
  operator?: HeaderOperator;
}>;

/** Only declared name/operator and verdict leave the transient inspection. */
export function assertManualHeaders(expectations: readonly HeaderExpectation[] | undefined,
  observation: HttpObservation, values?: ReadonlyMap<string, readonly string[]>): readonly ManualHeaderAssertion[] {
  if (!isHeaderExpectations(expectations)) return Object.freeze([Object.freeze({ verdict: 'UNSUPPORTED', reason: 'unsupported' } as const)]);
  if (!expectations) return Object.freeze([]);
  return Object.freeze(expectations.map((item): ManualHeaderAssertion => {
    const result = (verdict: Verdict, reason: ManualHeaderAssertion['reason']): ManualHeaderAssertion =>
      Object.freeze({ name: item.name, operator: item.operator, verdict, reason });
    if (observation.outcome !== 'observed' || values === undefined) return result(
      observation.outcome === 'blocked' ? 'BLOCKED' : observation.outcome === 'cancelled' ? 'CANCELLED' : 'INCONCLUSIVE', 'notObserved');
    const observed = values.get(item.name) ?? [];
    if (item.operator === 'exists' || item.operator === 'absent') {
      const matched = (observed.length > 0) === (item.operator === 'exists');
      return matched ? result('PASS', 'matched') : result('FAIL', 'mismatch');
    }
    if (!observed.length) return result('FAIL', 'mismatch');
    if (observed.length !== 1) return result('INCONCLUSIVE', 'ambiguous');
    const raw = observed[0];
    if (raw.length > 8192 || /[\x00-\x1f\x7f]/u.test(raw)) return result('INCONCLUSIVE', 'ambiguous');
    if (item.operator === 'mediaType') {
      const essence = raw.split(';', 1)[0].trim();
      if (!concreteMedia(essence)) return result('INCONCLUSIVE', 'ambiguous');
      return essence.toLowerCase() === item.value!.toLowerCase() ? result('PASS', 'matched') : result('FAIL', 'mismatch');
    }
    return raw === item.value ? result('PASS', 'matched') : result('FAIL', 'mismatch');
  }));
}
