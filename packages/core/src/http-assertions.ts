import type { HttpObservation } from './http-observation.ts';
import type { Verdict } from './contracts.ts';

export type StatusAssertion = Readonly<{
  kind: 'declared-status';
  verdict: Verdict;
  reason: 'matched' | 'undeclared' | 'noExpectation' | 'incompleteContract' | 'notObserved';
  expected: readonly string[];
  actual?: number;
  matched?: string;
}>;

/** OpenAPI response coverage only, not business success or schema validity. */
export function assertDeclaredStatus(
  observation: HttpObservation, declared: readonly string[], complete: boolean,
): StatusAssertion {
  const expected = Object.freeze([...new Set(declared)].sort());
  const result = (verdict: Verdict, reason: StatusAssertion['reason'], extra: { actual?: number; matched?: string } = {}): StatusAssertion =>
    Object.freeze({ kind: 'declared-status', verdict, reason, expected, ...extra });
  if (!complete || expected.length > 32 || expected.some((key) => !/^(?:[1-5][0-9]{2}|[1-5]XX|default)$/u.test(key))) {
    return result('UNSUPPORTED', 'incompleteContract');
  }
  if (!expected.length) return result('SKIP', 'noExpectation');
  if (!('status' in observation) || !Number.isInteger(observation.status) || observation.status < 200 || observation.status > 599) {
    return result(observation.outcome === 'cancelled' ? 'CANCELLED' :
      observation.outcome === 'blocked' ? 'BLOCKED' : 'INCONCLUSIVE', 'notObserved');
  }
  const actual = observation.status;
  const matched = [String(actual), String(Math.floor(actual / 100)) + 'XX', 'default'].find((key) => expected.includes(key));
  return matched ? result('PASS', 'matched', { actual, matched }) : result('FAIL', 'undeclared', { actual });
}
