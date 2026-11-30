import type { Verdict } from './contracts.ts';
import type { HttpObservation } from './http-observation.ts';
import { isBodyExpectation } from './request-preview.ts';
import type { BodyExpectation, RequestMethod } from './request-preview.ts';

export type ManualBodyAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'mismatch' | 'notObserved' | 'protocolSuppressed' | 'noExpectation' | 'unsupported';
  expected?: BodyExpectation;
}>;

/** Explicit user expectation about observed payload bytes only, never wire-level proof or schema validation. */
export function assertBody(
  expectation: BodyExpectation | undefined, method: RequestMethod, observation: HttpObservation,
): ManualBodyAssertion {
  const result = (verdict: Verdict, reason: ManualBodyAssertion['reason']): ManualBodyAssertion =>
    Object.freeze({ verdict, reason, ...(expectation && isBodyExpectation(expectation) ? { expected: expectation } : {}) });
  if (!isBodyExpectation(expectation)) return result('UNSUPPORTED', 'unsupported');
  if (!expectation) return result('SKIP', 'noExpectation');
  if (observation.outcome !== 'observed') return result(
    observation.outcome === 'blocked' ? 'BLOCKED' : observation.outcome === 'cancelled' ? 'CANCELLED' : 'INCONCLUSIVE', 'notObserved');
  // Node may suppress bodies for HEAD, 204 and 304: zero delivered bytes is not proof of wire absence.
  if (method === 'HEAD' || observation.status === 204 || observation.status === 304) {
    return result('INCONCLUSIVE', 'protocolSuppressed');
  }
  if (!Number.isSafeInteger(observation.bytes) || observation.bytes < 0) return result('INCONCLUSIVE', 'notObserved');
  return (observation.bytes > 0) === (expectation === 'present')
    ? result('PASS', 'matched') : result('FAIL', 'mismatch');
}
