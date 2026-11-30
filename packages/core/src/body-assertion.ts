import type { RequestMethod } from './request-preview.ts';
import type { Verdict } from './contracts.ts';
import type { HttpObservation } from './http-observation.ts';
import type { StatusAssertion } from './http-assertions.ts';

export type BodyAssertion = Readonly<{
  verdict: Verdict;
  reason: 'present' | 'empty' | 'undeclaredBody' | 'optionalBody' | 'protocolExcluded' | 'notObserved' | 'noExpectation' | 'incompleteContract';
}>;

/** Coverage of observed body presence, not schema validity or raw HTTP framing. */
export function assertDeclaredBody(
  status: StatusAssertion,
  observation: HttpObservation,
  method: RequestMethod,
  hasDeclaredContent: boolean,
): BodyAssertion {
  const result = (verdict: Verdict, reason: BodyAssertion['reason']): BodyAssertion =>
    Object.freeze({ verdict, reason });
  if (status.verdict === 'UNSUPPORTED') return result('UNSUPPORTED', 'incompleteContract');
  if (status.verdict !== 'PASS') {
    return result(status.verdict === 'FAIL' ? 'BLOCKED' : status.verdict,
      status.verdict === 'SKIP' ? 'noExpectation' : 'notObserved');
  }
  if (observation.outcome !== 'observed' || !Number.isSafeInteger(observation.bytes) ||
      observation.bytes < 0 || observation.status !== status.actual) {
    return result('INCONCLUSIVE', 'notObserved');
  }
  // Node's HTTP parser can suppress payloads for bodyless responses; do not claim wire validation.
  if (method === 'HEAD' || [204, 304].includes(observation.status)) {
    return result('SKIP', 'protocolExcluded');
  }
  if (observation.status === 205 || !hasDeclaredContent) {
    return observation.bytes === 0 ? result('PASS', 'empty') : result('FAIL', 'undeclaredBody');
  }
  // A declared representation does not by itself make a body mandatory.
  return observation.bytes === 0 ? result('INCONCLUSIVE', 'optionalBody') : result('PASS', 'present');
}
