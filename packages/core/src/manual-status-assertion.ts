import type { Verdict } from './contracts.ts';
import type { HttpObservation } from './http-observation.ts';

type Interval = Readonly<{ min: number; max: number }>;

/** Explicit alternatives: exact final status, status class, or inclusive interval. */
function statusIntervals(value: unknown): readonly Interval[] | undefined {
  if (typeof value !== 'string' || value.length > 63 || !value.length) return undefined;
  const rules = value.split(',');
  if (rules.length > 8 || new Set(rules).size !== rules.length) return undefined;
  const intervals: Interval[] = [];
  for (const rule of rules) {
    if (/^[2-5][0-9]{2}$/u.test(rule) && rule.length === 3) {
      intervals.push({ min: Number(rule), max: Number(rule) });
    } else if (/^[2-5]XX$/u.test(rule) && rule.length === 3) {
      const min = Number(rule[0]) * 100;
      intervals.push({ min, max: min + 99 });
    } else if (/^[2-5][0-9]{2}-[2-5][0-9]{2}$/u.test(rule) && rule.length === 7) {
      const min = Number(rule.slice(0, 3)), max = Number(rule.slice(4));
      if (min > max) return undefined;
      intervals.push({ min, max });
    } else return undefined;
  }
  return intervals;
}

export function isStatusExpectation(value: unknown): value is string | undefined {
  return value === undefined || statusIntervals(value) !== undefined;
}

export type ManualStatusAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'mismatch' | 'notObserved' | 'noExpectation' | 'unsupported';
  expected?: string;
  actual?: number;
}>;

/** Independent manual assertion about an observed final status, not business success. */
export function assertManualStatus(expectation: string | undefined, observation: HttpObservation): ManualStatusAssertion {
  const result = (verdict: Verdict, reason: ManualStatusAssertion['reason'], actual?: number): ManualStatusAssertion =>
    Object.freeze({ verdict, reason, ...(expectation !== undefined && isStatusExpectation(expectation) ? { expected: expectation } : {}), ...(actual !== undefined ? { actual } : {}) });
  if (expectation === undefined) return result('SKIP', 'noExpectation');
  const intervals = statusIntervals(expectation);
  if (!intervals) return result('UNSUPPORTED', 'unsupported');
  if ((observation.outcome !== 'observed' && observation.outcome !== 'redirect') ||
      !Number.isInteger(observation.status) || observation.status < 200 || observation.status > 599) {
    return result(observation.outcome === 'blocked' ? 'BLOCKED' : observation.outcome === 'cancelled' ? 'CANCELLED' : 'INCONCLUSIVE', 'notObserved');
  }
  const actual = observation.status;
  return intervals.some(({ min, max }) => actual >= min && actual <= max)
    ? result('PASS', 'matched', actual) : result('FAIL', 'mismatch', actual);
}
