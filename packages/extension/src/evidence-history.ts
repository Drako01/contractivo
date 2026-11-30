import { randomBytes } from 'node:crypto';
import { HISTORY_LIMIT, HISTORY_RETENTION_MS, compareEvidence } from '../../core/src/run-evidence.ts';
import type { RunEvidence, EvidenceComparison } from '../../core/src/run-evidence.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { recordRun } from '../../adapters/src/run-evidence.ts';
import { validateEvidence } from '../../adapters/src/evidence-validation.ts';
import type { RunResult } from '../../adapters/src/run-evidence.ts';

type HistoryEntry = Readonly<{ report: RunEvidence; comparisonKey?: string; provenance: 'local' | 'imported' }>;

/** One volatile history per trusted root; HMAC keys are never rendered or exported. */
export class EvidenceHistory {
  private readonly key = randomBytes(32);
  private entries: HistoryEntry[] = [];
  private baselineId?: string;
  private comparison?: EvidenceComparison;
  private prune(now: number): void {
    this.entries = this.entries.filter((entry) => now - entry.report.finishedAt <= HISTORY_RETENTION_MS).slice(0, HISTORY_LIMIT);
    if (!this.entries.some((entry) => entry.report.runId === this.baselineId)) {
      this.baselineId = undefined;
      this.comparison = undefined;
    }
    if (this.comparison && !this.entries.some((entry) => entry.report.runId === this.comparison?.currentId)) this.comparison = undefined;
  }
  append(plan: ExecutionPlan, result: RunResult, startedAt: number, finishedAt: number): RunEvidence {
    const entry = recordRun(plan, result, startedAt, finishedAt, this.key);
    this.entries.unshift(Object.freeze({ ...entry, provenance: 'local' as const }));
    this.comparison = undefined;
    this.prune(finishedAt);
    return entry.report;
  }
  /** Imported evidence is structurally verified, never authenticated or eligible for comparison. */
  importReport(raw: unknown, now: number): 'added' | 'duplicate' {
    const report = validateEvidence(raw);
    this.prune(now);
    if (report.finishedAt > now || now - report.finishedAt > HISTORY_RETENTION_MS) throw new Error('EVIDENCE_OUTSIDE_RETENTION');
    const previous = this.entries.find((entry) => entry.report.runId === report.runId);
    if (previous) {
      if (previous.report.digest !== report.digest) throw new Error('EVIDENCE_ID_CONFLICT');
      return 'duplicate';
    }
    if (this.entries.length >= HISTORY_LIMIT && report.finishedAt <= this.entries[this.entries.length-1].report.finishedAt) throw new Error('EVIDENCE_OUTSIDE_RETENTION');
    this.entries.push(Object.freeze({ report, provenance: 'imported' as const }));
    this.entries.sort((a,b) => b.report.finishedAt-a.report.finishedAt);
    this.comparison = undefined;
    this.prune(now);
    return 'added';
  }
  provenance(id: string): 'local' | 'imported' | undefined {
    return this.entries.find((entry) => entry.report.runId === id)?.provenance;
  }
  reports(now: number): readonly RunEvidence[] {
    this.prune(now);
    return Object.freeze(this.entries.map((entry) => entry.report));
  }
  view(now: number): Readonly<{ reports: readonly RunEvidence[]; importedIds: readonly string[]; baselineId?: string; comparison?: EvidenceComparison }> {
    const reports = this.reports(now);
    return Object.freeze({ reports, importedIds: Object.freeze(this.entries.filter((entry) => entry.provenance === 'imported').map((entry) => entry.report.runId)), baselineId: this.baselineId, comparison: this.comparison });
  }
  chooseBaseline(id: string, now: number): boolean {
    this.prune(now);
    if (!this.entries.some((entry) => entry.report.runId === id)) return false;
    this.baselineId = id;
    this.comparison = undefined;
    return true;
  }
  compareLatest(fixtureConfirmed: boolean, now: number): EvidenceComparison | undefined {
    this.prune(now);
    const baseline = this.entries.find((entry) => entry.report.runId === this.baselineId);
    const current = this.entries[0];
    if (!baseline || !current || baseline === current) return undefined;
    this.comparison = compareEvidence(baseline.report, current.report, fixtureConfirmed && baseline.provenance === 'local' && current.provenance === 'local' &&
      baseline.comparisonKey !== undefined && baseline.comparisonKey === current.comparisonKey);
    return this.comparison;
  }
  clearBaseline(): void { this.baselineId = undefined; this.comparison = undefined; }
  clear(): void { this.entries = []; this.clearBaseline(); }
}
