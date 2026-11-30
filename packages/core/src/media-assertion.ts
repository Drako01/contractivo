import type { Verdict } from './contracts.ts';
import type { HttpObservation } from './http-observation.ts';
import type { StatusAssertion } from './http-assertions.ts';

export type MediaAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'undeclared' | 'missing' | 'ambiguous' | 'notObserved' | 'noExpectation' | 'incompleteContract';
  expected: readonly string[];
}>;

const concrete = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu;
const range = /^(?:[a-z0-9!#$&^_.+-]+\/\*|\*\/\*)$/iu;

/** Compare media type essence only. Never return response header values or parameters. */
export function assertDeclaredMedia(
  status: StatusAssertion,
  observation: HttpObservation,
  declared: readonly string[],
  contentTypes?: readonly string[],
): MediaAssertion {
  const expected = Object.freeze([...new Set(declared)].sort());
  const result = (verdict: Verdict, reason: MediaAssertion['reason']): MediaAssertion =>
    Object.freeze({ verdict, reason, expected });
  if (status.verdict === 'UNSUPPORTED' || expected.length > 16 ||
      expected.some((value) => value.length > 128 || (!concrete.test(value) && !range.test(value)))) {
    return result('UNSUPPORTED', 'incompleteContract');
  }
  if (status.verdict !== 'PASS') {
    return result(status.verdict === 'FAIL' ? 'BLOCKED' : status.verdict,
      status.verdict === 'SKIP' ? 'noExpectation' : 'notObserved');
  }
  if (!expected.length) return result('SKIP', 'noExpectation');
  if (observation.outcome !== 'observed' || observation.bytes === 0 || contentTypes === undefined) {
    return result('INCONCLUSIVE', 'notObserved');
  }
  if (!contentTypes.length) return result('FAIL', 'missing');
  if (contentTypes.length !== 1) return result('INCONCLUSIVE', 'ambiguous');
  const essence = contentTypes[0]?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (!concrete.test(essence) || essence.length > 128) return result('INCONCLUSIVE', 'ambiguous');
  const family = essence.split('/')[0] + '/*';
  return expected.some((value) => [essence, family, '*/*'].includes(value.toLowerCase()))
    ? result('PASS', 'matched') : result('FAIL', 'undeclared');
}
