import type { RunEvidence } from './run-evidence.ts';
export type GateResult = Readonly<{ gate: 'strict'; exitCode: 0 | 1 | 3 | 4 | 130; reason: string }>;

/** Explicit single-request gate, distinct from a claim of business coverage or report authenticity. */
export function strictEvidenceGate(report: RunEvidence): GateResult {
  const result = (exitCode: GateResult['exitCode'], reason: string): GateResult => Object.freeze({gate:'strict',exitCode,reason});
  if (report.executionStatus === 'cancelled') return result(130,'cancelled');
  if (report.executionStatus === 'blocked') return result(4,'blocked');
  if (report.executionStatus !== 'completed') return result(3,'operationalError');
  if (report.counts.FAIL > 0) return result(1,'functionalFailure');
  if (report.verdict !== 'PASS' || report.results.some((row) => row.verdict !== 'PASS' &&
      !(row.verdict === 'SKIP' && row.reason === 'noExpectation'))) return result(3,'incompleteEvidence');
  return result(0,'evaluatedAssertionsPassed');
}
