import type { Verdict } from './contracts.ts';
import type { RequestMethod } from './request-preview.ts';
import type { HttpObservation } from './http-observation.ts';

export const HISTORY_LIMIT = 100;
export const HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const verdicts = ['PASS', 'FAIL', 'INCONCLUSIVE', 'BLOCKED', 'SKIP', 'CANCELLED', 'UNSUPPORTED'] as const;
export type EvidenceRow = Readonly<{ id: string; verdict: Verdict; reason: string }>;
export type RunEvidence = Readonly<{
  schemaVersion: 1; kind: 'single-request'; runId: string; startedAt: number; finishedAt: number;
  contractSha256: string; planSha256: string; method: RequestMethod;
  executionStatus: 'completed' | 'error' | 'cancelled' | 'blocked';
  observation: HttpObservation; results: readonly EvidenceRow[];
  counts: Readonly<Record<Verdict, number>>;
  verdict: 'PASS' | 'FAIL' | 'INCONCLUSIVE';
  limitations: readonly string[]; digest: string;
}>;
export type ComparisonClass = 'introduced' | 'existing' | 'resolved' | 'stable' | 'unknown' | 'notComparable';
export type EvidenceComparison = Readonly<{
  baselineId: string; currentId: string; baselineDigest: string; currentDigest: string;
  compatible: boolean; rows: readonly Readonly<{ id: string; classification: ComparisonClass }>[];
}>;
const safeReasons = new Set([
  'matched', 'mismatch', 'undeclared', 'missing', 'ambiguous', 'notObserved', 'noExpectation',
  'incompleteContract', 'present', 'empty', 'undeclaredBody', 'optionalBody', 'protocolExcluded',
  'protocolSuppressed', 'unsupported', 'typeMismatch', 'invalidJson', 'observationLimit', 'ambiguousJson',
]);
export function isEvidenceReason(reason: unknown): reason is string { return typeof reason === 'string' && safeReasons.has(reason); }

export function evidenceRow(id: string, result: Readonly<{ verdict: Verdict; reason: string }>): EvidenceRow {
  if (!/^(?:declared-(?:status|media|headers|body|schema)|manual-(?:status|body|header-[1-4]|pointer-[1-4]))$/u.test(id) ||
      !verdicts.includes(result.verdict)) throw new Error('INVALID_EVIDENCE_ROW');
  return Object.freeze({ id, verdict: safeReasons.has(result.reason) ? result.verdict : 'INCONCLUSIVE',
    reason: safeReasons.has(result.reason) ? result.reason : 'unsupported' });
}
export function countEvidence(rows: readonly EvidenceRow[]): RunEvidence['counts'] {
  const counts: Record<Verdict, number> = { PASS: 0, FAIL: 0, INCONCLUSIVE: 0, BLOCKED: 0, SKIP: 0, CANCELLED: 0, UNSUPPORTED: 0 };
  for (const row of rows) counts[row.verdict]++;
  return Object.freeze(counts);
}
/** PASS concerns evaluated assertions only. No expectation is explicitly SKIP, never PASS. */
export function evidenceVerdict(rows: readonly EvidenceRow[], observation: HttpObservation): RunEvidence['verdict'] {
  if (rows.some((row) => row.verdict === 'FAIL')) return 'FAIL';
  if (observation.outcome !== 'observed' || !rows.some((row) => row.verdict === 'PASS') ||
      rows.some((row) => row.verdict !== 'PASS' && !(row.verdict === 'SKIP' && row.reason === 'noExpectation'))) return 'INCONCLUSIVE';
  return 'PASS';
}
export function compareEvidence(baseline: RunEvidence, current: RunEvidence, compatible: boolean): EvidenceComparison {
  const canCompare = compatible && baseline.runId !== current.runId &&
    baseline.executionStatus === 'completed' && current.executionStatus === 'completed' &&
    baseline.method === current.method && (current.method === 'GET' || current.method === 'HEAD') &&
    baseline.contractSha256 === current.contractSha256;
  const before = new Map(baseline.results.map((row) => [row.id, row.verdict]));
  const after = new Map(current.results.map((row) => [row.id, row.verdict]));
  const ids = [...new Set([...before.keys(), ...after.keys()])].sort();
  const rows = ids.map((id) => {
    const a = before.get(id), b = after.get(id);
    let classification: ComparisonClass = 'unknown';
    if (!canCompare) classification = 'notComparable';
    else if (a === 'PASS' && b === 'FAIL') classification = 'introduced';
    else if (a === 'FAIL' && b === 'FAIL') classification = 'existing';
    else if (a === 'FAIL' && b === 'PASS') classification = 'resolved';
    else if (a === 'PASS' && b === 'PASS') classification = 'stable';
    return Object.freeze({ id, classification });
  });
  return Object.freeze({ baselineId: baseline.runId, currentId: current.runId, baselineDigest: baseline.digest,
    currentDigest: current.digest, compatible: canCompare, rows: Object.freeze(rows) });
}
