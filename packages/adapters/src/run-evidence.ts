import { createHash, createHmac, randomBytes } from 'node:crypto';
import { canonicalPlan } from '../../core/src/execution-plan.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { countEvidence, evidenceRow, evidenceVerdict } from '../../core/src/run-evidence.ts';
import type { EvidenceRow, RunEvidence } from '../../core/src/run-evidence.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import type { executeDeclaredAssertions } from './http-assertions.ts';

export type RunResult = Awaited<ReturnType<typeof executeDeclaredAssertions>>;
export type RecordedRun = Readonly<{ report: RunEvidence; comparisonKey: string }>;
export const evidenceFormats = ['json', 'markdown', 'junit'] as const;
export type EvidenceFormat = (typeof evidenceFormats)[number];
const hash = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

function safeObservation(raw: HttpObservation): HttpObservation {
  if ('status' in raw) {
    if (!['observed', 'redirect'].includes(raw.outcome) || !Number.isSafeInteger(raw.status) || raw.status < 200 || raw.status > 599 ||
        !Number.isSafeInteger(raw.bytes) || raw.bytes < 0 || raw.bytes > 1_048_576) throw new Error('INVALID_OBSERVATION');
    return Object.freeze({ outcome: raw.outcome, status: raw.status, bytes: raw.bytes });
  }
  if (!['blocked', 'cancelled', 'timeout', 'responseLimit', 'encoding', 'connection'].includes(raw.outcome)) throw new Error('INVALID_OBSERVATION');
  return Object.freeze({ outcome: raw.outcome });
}

/** Allowlisted projection: never spread raw request, observation or assertion objects into a report. */
export function recordRun(plan: ExecutionPlan, result: RunResult, startedAt: number, finishedAt: number, sessionKey: Uint8Array): RecordedRun {
  if (!Number.isSafeInteger(startedAt) || !Number.isSafeInteger(finishedAt) || startedAt < 0 ||
      finishedAt < startedAt || finishedAt > 8_640_000_000_000_000 || sessionKey.byteLength !== 32 ||
      !/^[a-f0-9]{64}$/u.test(plan.sha256) || !/^[a-f0-9]{64}$/u.test(plan.request.contractSha256) ||
      !['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(plan.request.method)) throw new Error('INVALID_EVIDENCE_CONTEXT');
  const observation = safeObservation(result.observation);
  const rows: EvidenceRow[] = [
    evidenceRow('declared-status', result.assertion), evidenceRow('declared-media', result.media),
    evidenceRow('declared-headers', result.headers), evidenceRow('declared-body', result.body),
    evidenceRow('declared-schema', result.schema),
  ];
  if (plan.request.statusExpectation !== undefined) rows.push(evidenceRow('manual-status', result.manualStatus));
  if (plan.request.bodyExpectation !== undefined) rows.push(evidenceRow('manual-body', result.manualBody));
  const headers = plan.request.headerExpectations?.length ?? 0;
  const pointers = plan.request.pointerExpectations?.length ?? (plan.request.pointerExpectation ? 1 : 0);
  if (headers > 4 || pointers > 4) throw new Error('INVALID_EVIDENCE_CONTEXT');
  for (let i = 0; i < headers; i++) rows.push(evidenceRow('manual-header-' + (i + 1), result.manualHeaders[i] ?? { verdict: 'INCONCLUSIVE', reason: 'notObserved' }));
  for (let i = 0; i < pointers; i++) rows.push(evidenceRow('manual-pointer-' + (i + 1), result.pointers[i] ?? { verdict: 'INCONCLUSIVE', reason: 'notObserved' }));
  const executionStatus: RunEvidence['executionStatus'] = observation.outcome === 'observed' ? 'completed' :
    observation.outcome === 'cancelled' ? 'cancelled' : observation.outcome === 'blocked' ? 'blocked' : 'error';
  const body: Omit<RunEvidence, 'digest'> = Object.freeze({
    schemaVersion: 1, kind: 'single-request', runId: randomBytes(16).toString('hex'),
    startedAt, finishedAt, contractSha256: plan.request.contractSha256, planSha256: plan.sha256,
    method: plan.request.method, executionStatus, observation, results: Object.freeze(rows),
    counts: countEvidence(rows), verdict: evidenceVerdict(rows, observation),
    limitations: Object.freeze(['single-request-only', 'no-business-coverage-claim', 'no-raw-payload-or-credentials', 'fixture-equivalence-not-verified']),
  });
  const report = Object.freeze({ ...body, digest: hash(JSON.stringify(body)) });
  const comparisonKey = createHmac('sha256', sessionKey).update(canonicalPlan({
    ...plan, projectId: '0'.repeat(32), createdAt: 0, expiresAt: 0,
  }), 'utf8').digest('hex');
  return Object.freeze({ report, comparisonKey });
}
export function verifyEvidence(report: RunEvidence): boolean {
  const { digest, ...body } = report;
  return /^[a-f0-9]{64}$/u.test(digest) && hash(JSON.stringify(body)) === digest;
}
const xml = (value: string): string => value.replace(/[&<>"']/gu, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[char]!);
export function evidenceFilename(report: RunEvidence, format: EvidenceFormat): string {
  if (!/^[a-f0-9]{32}$/u.test(report.runId) || !evidenceFormats.includes(format)) throw new Error('INVALID_EVIDENCE_EXPORT');
  return 'contractivo-run-' + report.runId + '.' + ({ json: 'json', markdown: 'md', junit: 'xml' } as const)[format];
}
/** Only internally generated reports, no imports or arbitrary templates. */
export function renderEvidence(report: RunEvidence, format: EvidenceFormat): string {
  if (!verifyEvidence(report) || !evidenceFormats.includes(format)) throw new Error('INVALID_EVIDENCE_EXPORT');
  if (format === 'json') return JSON.stringify(report, null, 2) + '\n';
  if (format === 'markdown') return [
    '# Contractivo — single-request evidence', '',
    '- Run: ' + report.runId, '- Contract SHA-256: ' + report.contractSha256,
    '- Plan SHA-256: ' + report.planSha256, '- Digest: ' + report.digest,
    '- Method: ' + report.method, '- Execution: ' + report.executionStatus,
    '- Evaluated assertions: ' + report.verdict, '- Started (UTC): ' + new Date(report.startedAt).toISOString(),
    '- Finished (UTC): ' + new Date(report.finishedAt).toISOString(), '- HTTP outcome: ' + report.observation.outcome,
    ...('status' in report.observation ? ['- HTTP status: ' + report.observation.status, '- Bytes: ' + report.observation.bytes] : []),
    '', '| Assertion | Verdict | Reason |', '| --- | --- | --- |',
    ...report.results.map((row) => '| ' + row.id + ' | ' + row.verdict + ' | ' + row.reason + ' |'),
    '', 'Counts: ' + Object.entries(report.counts).map(([key, value]) => key + '=' + value).join(', '),
    '', 'Limitations: ' + report.limitations.join('; '), '',
  ].join('\n');
  const errors = report.counts.INCONCLUSIVE + Number(report.executionStatus !== 'completed');
  const skipped = report.counts.SKIP + report.counts.BLOCKED + report.counts.CANCELLED + report.counts.UNSUPPORTED;
  const cases = report.results.map((row) => {
    const content = row.verdict === 'FAIL' ? '<failure message="' + xml(row.reason) + '"/>' :
      row.verdict === 'INCONCLUSIVE' ? '<error message="' + xml(row.reason) + '"/>' :
      row.verdict === 'PASS' ? '' : '<skipped message="' + xml(row.verdict + ': ' + row.reason) + '"/>';
    return '<testcase classname="contractivo.assertions" name="' + xml(row.id) + '">' + content + '</testcase>';
  });
  if (report.executionStatus !== 'completed') cases.push('<testcase classname="contractivo.transport" name="execution"><error message="' + xml(report.observation.outcome) + '"/></testcase>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="contractivo" tests="' + cases.length +
    '" failures="' + report.counts.FAIL + '" errors="' + errors + '" skipped="' + skipped + '">\n' +
    '<properties><property name="runId" value="' + xml(report.runId) + '"/><property name="digest" value="' + xml(report.digest) +
    '"/><property name="verdict" value="' + report.verdict + '"/><property name="limitations" value="' + xml(report.limitations.join('; ')) + '"/></properties>\n' +
    cases.join('\n') + '\n</testsuite>\n';
}
