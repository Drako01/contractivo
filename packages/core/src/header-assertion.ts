import type { Verdict } from './contracts.ts';
import type { HttpObservation } from './http-observation.ts';
import type { StatusAssertion } from './http-assertions.ts';

export type HeaderAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'missing' | 'notObserved' | 'noExpectation' | 'incompleteContract';
  expected: readonly string[];
  missing: readonly string[];
}>;

/** Presence only; retain declared names, never observed names or values. */
export function assertRequiredHeaders(
  status: StatusAssertion, observation: HttpObservation,
  declared: readonly string[], observedNames?: readonly string[],
): HeaderAssertion {
  const expected = Object.freeze([...new Set(declared.map((name) => name.toLowerCase()))].sort());
  const result = (verdict: Verdict, reason: HeaderAssertion['reason'], missing: readonly string[] = []): HeaderAssertion =>
    Object.freeze({ verdict, reason, expected, missing: Object.freeze([...missing]) });
  if (status.verdict === 'UNSUPPORTED' || expected.length > 32 ||
      expected.some((name) => !/^[!#$%&'*+.^_`|~0-9a-z-]{1,128}$/u.test(name) || name === 'content-type')) {
    return result('UNSUPPORTED', 'incompleteContract');
  }
  if (status.verdict !== 'PASS') {
    return result(status.verdict === 'FAIL' ? 'BLOCKED' : status.verdict,
      status.verdict === 'SKIP' ? 'noExpectation' : 'notObserved');
  }
  if (!expected.length) return result('SKIP', 'noExpectation');
  if (observation.outcome !== 'observed' || observedNames === undefined) return result('INCONCLUSIVE', 'notObserved');
  const present = new Set(observedNames.map((name) => name.toLowerCase()));
  const missing = expected.filter((name) => !present.has(name));
  return missing.length ? result('FAIL', 'missing', missing) : result('PASS', 'matched');
}
