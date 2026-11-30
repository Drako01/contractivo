import type { RequestMethod } from '../../core/src/request-preview.ts';
import { assertPointer, isPointerExpectation } from '../../core/src/pointer-assertion.ts';
import type { PointerAssertion, PointerExpectation } from '../../core/src/pointer-assertion.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';

export function evaluatePointer(expectation: PointerExpectation | undefined, method: RequestMethod,
  observation: HttpObservation, contentTypes?: readonly string[], body?: Uint8Array): PointerAssertion {
  const result = (verdict: PointerAssertion['verdict'], reason: PointerAssertion['reason']): PointerAssertion => Object.freeze({ verdict, reason });
  if (!isPointerExpectation(expectation)) return result('UNSUPPORTED', 'unsupported');
  if (!expectation) return result('SKIP', 'noExpectation');
  if (observation.outcome !== 'observed') return result(
    observation.outcome === 'blocked' ? 'BLOCKED' : observation.outcome === 'cancelled' ? 'CANCELLED' : 'INCONCLUSIVE', 'notObserved');
  if (method === 'HEAD' || [204, 304].includes(observation.status) || !observation.bytes ||
      !body || body.byteLength !== observation.bytes || contentTypes?.length !== 1) return result('INCONCLUSIVE', 'notObserved');
  const header = contentTypes[0];
  const essence = header.split(';', 1)[0].trim().toLowerCase();
  if (!/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)$/u.test(essence) ||
      !/^\s*application\/[a-z0-9!#$&^_.+-]+\s*(?:;\s*charset\s*=\s*(?:utf-8|"utf-8")\s*)?$/iu.test(header)) return result('UNSUPPORTED', 'unsupported');
  try { return assertPointer(expectation, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body)); }
  catch { return result('FAIL', 'invalidJson'); }
}
