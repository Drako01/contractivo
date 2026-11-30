import { randomBytes } from 'node:crypto';
import { HISTORY_LIMIT, HISTORY_RETENTION_MS, compareEvidence } from '../../core/src/run-evidence.ts';
import type { RunEvidence, EvidenceComparison } from '../../core/src/run-evidence.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { recordRun } from '../../adapters/src/run-evidence.ts';
import type { RecordedRun, RunResult } from '../../adapters/src/run-evidence.ts';

/** One volatile history per trusted root; HMAC keys are never rendered or exported. */
export class EvidenceHistory {
  private readonly key = randomBytes(32);
  private entries: RecordedRun[] = [];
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
    this.entries.unshift(entry);
    this.comparison = undefined;
    this.prune(finishedAt);
    return entry.report;
  }
  reports(now: number): readonly RunEvidence[] {
    this.prune(now);
    return Object.freeze(this.entries.map((entry) => entry.report));
  }
  view(now: number): Readonly<{ reports: readonly RunEvidence[]; baselineId?: string; comparison?: EvidenceComparison }> {
    const reports = this.reports(now);
    return Object.freeze({ reports, baselineId: this.baselineId, comparison: this.comparison });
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
    this.comparison = compareEvidence(baseline.report, current.report, fixtureConfirmed && baseline.comparisonKey === current.comparisonKey);
    return this.comparison;
  }
  clearBaseline(): void { this.baselineId = undefined; this.comparison = undefined; }
  clear(): void { this.entries = []; this.clearBaseline(); }
}
