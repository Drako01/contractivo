import { createHash } from 'node:crypto';
import { parseObservedShape } from '../../core/src/json-shape.ts';
import { countEvidence, evidenceRow, evidenceVerdict, isEvidenceReason, verdicts } from '../../core/src/run-evidence.ts';
import type { EvidenceRow, RunEvidence } from '../../core/src/run-evidence.ts';
import type { Verdict } from '../../core/src/contracts.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import type { RequestMethod } from '../../core/src/request-preview.ts';
import { readWorkspaceText } from './workspace-text.ts';
import { extname } from 'node:path';

export const MAX_EVIDENCE_BYTES = 32768;
export const EVIDENCE_LIMITATIONS = Object.freeze(['single-request-only', 'no-business-coverage-claim',
  'no-raw-payload-or-credentials', 'fixture-equivalence-not-verified']);
const SHA = /^[a-f0-9]{64}$/u;
const ID = /^[a-f0-9]{32}$/u;
const DECLARED = ['declared-status', 'declared-media', 'declared-headers', 'declared-body', 'declared-schema'];
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];
type Dict = Record<string, unknown>;

function invalid(): never { throw new Error('INVALID_EVIDENCE'); }
function object(value: unknown): Dict {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) return invalid();
  return value as Dict;
}
function exact(value: Dict, keys: readonly string[]): void {
  if (Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) invalid();
}
function string(value: unknown, regex: RegExp): string {
  if (typeof value !== 'string' || !regex.test(value)) return invalid();
  return value;
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return invalid();
  return value;
}
function observationOf(raw: unknown): HttpObservation {
  const item = object(raw);
  if (item.outcome === 'observed' || item.outcome === 'redirect') {
    exact(item, ['outcome', 'status', 'bytes']);
    const status = integer(item.status, 200, 599), bytes = integer(item.bytes, 0, 1048576);
    if (item.outcome === 'redirect' && (![301,302,303,307,308].includes(status) || bytes !== 0)) invalid();
    if (item.outcome === 'observed' && [301,302,303,307,308].includes(status)) invalid();
    return Object.freeze({ outcome: item.outcome, status, bytes });
  }
  exact(item, ['outcome']);
  const outcome = item.outcome;
  if (outcome !== 'blocked' && outcome !== 'cancelled' && outcome !== 'timeout' &&
      outcome !== 'responseLimit' && outcome !== 'encoding' && outcome !== 'connection') return invalid();
  return Object.freeze({ outcome });
}
function resultRows(raw: unknown): readonly EvidenceRow[] {
  if (!Array.isArray(raw) || raw.length < 5 || raw.length > 15) return invalid();
  const rows = raw.map((entry: unknown) => {
    const item = object(entry);
    exact(item, ['id', 'verdict', 'reason']);
    if (typeof item.id !== 'string' || typeof item.verdict !== 'string' ||
        !(verdicts as readonly string[]).includes(item.verdict) || !isEvidenceReason(item.reason)) return invalid();
    const row = evidenceRow(item.id, { verdict: item.verdict as Verdict, reason: item.reason });
    if (row.reason === 'noExpectation' && row.verdict !== 'SKIP') invalid();
    return row;
  });
  const ids = rows.map((row) => row.id);
  if (new Set(ids).size !== ids.length || DECLARED.some((id, i) => ids[i] !== id)) invalid();
  let index = 5;
  if (ids[index] === 'manual-status') index++;
  if (ids[index] === 'manual-body') index++;
  for (const kind of ['header','pointer']) for (let i=1; i<=4 && ids[index] === 'manual-' + kind + '-' + i; i++) index++;
  if (index !== ids.length) invalid();
  return Object.freeze(rows);
}
export function evidenceDigest(body: Omit<RunEvidence, 'digest'>): string {
  return createHash('sha256').update(JSON.stringify(body), 'utf8').digest('hex');
}

/** Strict canonical v1 projection, including redundant count/verdict reconciliation. Digest is not authentication. */
export function validateEvidence(raw: unknown): RunEvidence {
  const item = object(raw);
  exact(item, ['schemaVersion','kind','runId','startedAt','finishedAt','contractSha256','planSha256','method',
    'executionStatus','observation','results','counts','verdict','limitations','digest']);
  if (item.schemaVersion !== 1 || item.kind !== 'single-request' ||
      typeof item.method !== 'string' || !METHODS.includes(item.method)) invalid();
  const startedAt = integer(item.startedAt, 0, 8640000000000000);
  const finishedAt = integer(item.finishedAt, startedAt, 8640000000000000);
  const observation = observationOf(item.observation);
  const executionStatus: RunEvidence['executionStatus'] = observation.outcome === 'observed' ? 'completed' :
    observation.outcome === 'cancelled' ? 'cancelled' : observation.outcome === 'blocked' ? 'blocked' : 'error';
  if (item.executionStatus !== executionStatus) invalid();
  const results = resultRows(item.results);
  const counts = countEvidence(results);
  const rawCounts = object(item.counts);
  exact(rawCounts, verdicts);
  if (verdicts.some((v) => rawCounts[v] !== counts[v])) invalid();
  const verdict = evidenceVerdict(results, observation);
  if (item.verdict !== verdict || !Array.isArray(item.limitations) ||
      JSON.stringify(item.limitations) !== JSON.stringify(EVIDENCE_LIMITATIONS)) invalid();
  const body: Omit<RunEvidence, 'digest'> = Object.freeze({
    schemaVersion: 1, kind: 'single-request', runId: string(item.runId, ID), startedAt, finishedAt,
    contractSha256: string(item.contractSha256, SHA), planSha256: string(item.planSha256, SHA),
    method: item.method as RequestMethod, executionStatus, observation, results, counts, verdict,
    limitations: EVIDENCE_LIMITATIONS,
  });
  const digest = string(item.digest, SHA);
  if (evidenceDigest(body) !== digest) invalid();
  return Object.freeze({ ...body, digest });
}

export function parseEvidence(input: string): RunEvidence {
  if (Buffer.byteLength(input, 'utf8') > MAX_EVIDENCE_BYTES || !parseObservedShape(input, true, false).ok) invalid();
  try { return validateEvidence(JSON.parse(input)); } catch { return invalid(); }
}
export async function importEvidenceFile(root: string, file: string): Promise<RunEvidence> {
  if (extname(file).toLowerCase() !== '.json') return invalid();
  const { text } = await readWorkspaceText(root, file, MAX_EVIDENCE_BYTES);
  return parseEvidence(text);
}
