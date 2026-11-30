import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { executeDeclaredAssertions } from '../../adapters/src/http-assertions.ts';
import { recordRun } from '../../adapters/src/run-evidence.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import { parseScenario, selectScenario, scenarioExit, SCENARIO_TIMEOUT_MS } from '../../core/src/scenario.ts';
import type { SelectedStep, StepOutcome } from '../../core/src/scenario.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { cliExecutionPlan, prepareCliConfig, workspaceRelative } from './local-request-config.ts';
import type { PreparedConfig } from './local-request-config.ts';
import { scenarioDigest, validateScenarioEvidence, renderScenarioEvidence, SCENARIO_LIMITATIONS } from '../../adapters/src/scenario-evidence.ts';
import type { ScenarioEvidence, ScenarioEvidenceRow } from '../../adapters/src/scenario-evidence.ts';
export type ScenarioIO = Readonly<{ stdout: (text: string) => void; stderr: (text: string) => void }>;

const hash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
type PreparedStep = Readonly<{ selected: SelectedStep; prepared: PreparedConfig; plan: ExecutionPlan }>;
export type PreparedScenario = Readonly<{ sha256: string; configSha256: string; steps: readonly PreparedStep[]; omitted: readonly number[]; createdAt: number; expiresAt: number }>;
type Row = ScenarioEvidenceRow;
export async function prepareScenario(root: string, path: string, tag: string | undefined, createdAt: number): Promise<PreparedScenario> {
  if (!workspaceRelative(path) || !path.endsWith('.json')) throw new Error('INVALID_SCENARIO');
  const source = await readWorkspaceText(root, resolve(root, path), 32768);
  const scenario = parseScenario(parseBoundedControlJson(source.text, 32768), workspaceRelative);
  const selected = selectScenario(scenario, tag);
  const steps: PreparedStep[] = [];
  for (const item of selected) {
    const prepared = await prepareCliConfig(root, item.step.config);
    if (steps.length && prepared.environment.baseUrl !== steps[0].prepared.environment.baseUrl) throw new Error('MIXED_SCENARIO_TARGETS');
    steps.push(Object.freeze({ selected: item, prepared, plan: cliExecutionPlan(prepared, createdAt) }));
  }
  const configSha256 = hash(source.text);
  const omitted = scenario.steps.flatMap((_step, index) => selected.some((item) => item.index === index + 1) ? [] : [index + 1]);
  const sha256 = hash(JSON.stringify([1, root, source.source, configSha256, tag ?? null, createdAt, SCENARIO_TIMEOUT_MS,
    steps.map(({ selected, plan }) => [selected.index, selected.prerequisite, plan.sha256]), omitted]));
  return Object.freeze({ sha256, configSha256, steps: Object.freeze(steps), omitted: Object.freeze(omitted), createdAt, expiresAt: steps[0].plan.expiresAt });
}
export function scenarioReceipt(plan: PreparedScenario) {
  return { schemaVersion: 1, kind: 'scenario-plan-review', planSha256: plan.sha256, configSha256: plan.configSha256,
    createdAt: plan.createdAt, expiresAt: plan.expiresAt, runTimeoutMs: SCENARIO_TIMEOUT_MS, requestCount: plan.steps.length,
    omitted: plan.omitted, steps: plan.steps.map(({ selected, plan }) => ({ index: selected.index, prerequisite: selected.prerequisite,
      method: plan.request.method, contractSha256: plan.request.contractSha256, planSha256: plan.sha256 })),
    review: 'Inspect the exact scenario, request configs and contracts before approving; synthetic loopback only.' };
}
export async function runScenarioCommand(command: string, values: ReadonlyMap<string, string>, root: string, io: ScenarioIO,
  signal: AbortSignal, now: () => number, allowed: () => boolean = () => true): Promise<number> {
  const fail = (code: number, reason: string): number => { io.stderr('Contractivo: ' + reason + '\n'); return code; };
  const path = values.get('config'), tag = values.get('tag');
  if (!workspaceRelative(path)) return fail(2, 'INVALID_SCENARIO_PATH');
  const running = command === 'scenario-run';
  const raw = values.get('created-at') ?? '', approval = values.get('approve') ?? '';
  if (running && (!values.has('allow-network') || !/^(?:0|[1-9]\d{0,15})$/u.test(raw) || !/^[a-f0-9]{64}$/u.test(approval))) return fail(4, 'EXPLICIT_PLAN_APPROVAL_REQUIRED');
  const createdAt = running ? Number(raw) : now();
  let plan: PreparedScenario;
  try { plan = await prepareScenario(root, path, tag, createdAt); } catch { return fail(2, 'INVALID_SCENARIO'); }
  if (signal.aborted) return fail(130, 'CANCELLED');
  if (!allowed()) return fail(4, 'CONTEXT_CHANGED');
  if (!running) {
    io.stdout(JSON.stringify(scenarioReceipt(plan), null, 2) + '\n');
    return 0;
  }
  const current = () => now() >= plan.createdAt && now() < plan.expiresAt;
  if (approval !== plan.sha256 || !current()) return fail(4, 'STALE_OR_ALTERED_APPROVAL');
  const startedAt = now(), deadline = AbortSignal.timeout(SCENARIO_TIMEOUT_MS);
  const combined = AbortSignal.any([signal, deadline]);
  const outcomes = new Map<string, StepOutcome>();
  const rows: Row[] = [];
  let securityBlocked = false;
  for (const item of plan.steps) {
    const { selected, plan: requestPlan } = item;
    let row: Row;
    if (signal.aborted) row = { index: selected.index, outcome: 'CANCELLED', reason: 'cancelled' };
    else if (deadline.aborted) row = { index: selected.index, outcome: 'BLOCKED', reason: 'runTimeout' };
    else if (!allowed() || securityBlocked) { securityBlocked = true; row = { index: selected.index, outcome: 'BLOCKED', reason: 'staleApproval' }; }
    else if (selected.step.dependsOn.some((id) => outcomes.get(id) !== 'PASS')) row = { index: selected.index, outcome: 'BLOCKED', reason: 'dependencyNotPassed' };
    else {
      // Re-read every selected input before each IO. No new plan is ever implicitly approved.
      let fresh: PreparedScenario | undefined;
      try { fresh = await prepareScenario(root, path, tag, createdAt); } catch { /* fail closed below */ }
      if (signal.aborted) row = { index: selected.index, outcome: 'CANCELLED', reason: 'cancelled' };
      else if (deadline.aborted) row = { index: selected.index, outcome: 'BLOCKED', reason: 'runTimeout' };
      else if (!allowed() || !fresh || fresh.sha256 !== approval || !current()) {
        securityBlocked = true;
        row = { index: selected.index, outcome: 'BLOCKED', reason: 'staleApproval' };
      } else {
        const request = fresh.steps.find((step) => step.selected.index === selected.index)!;
        const started = now();
        try {
          const result = await executeDeclaredAssertions(request.prepared.inventory, requestPlan, combined);
          const evidence = recordRun(requestPlan, result, started, Math.max(started, now()), randomBytes(32)).report;
          const gate = strictEvidenceGate(evidence);
          if (gate.exitCode === 4) securityBlocked = true;
          const outcome: StepOutcome = signal.aborted ? 'CANCELLED' : deadline.aborted ? 'INCONCLUSIVE' :
            gate.exitCode === 0 ? 'PASS' : gate.exitCode === 1 ? 'FAIL' : gate.exitCode === 4 ? 'BLOCKED' : 'INCONCLUSIVE';
          row = { index: selected.index, outcome, reason: signal.aborted ? 'cancelled' : deadline.aborted ? 'runTimeout' : gate.reason, evidence };
        } catch { row = { index: selected.index, outcome: signal.aborted ? 'CANCELLED' : 'INCONCLUSIVE', reason: 'operationalError' }; }
      }
    }
    outcomes.set(selected.step.id, row.outcome);
    rows.push(row);
  }
  const exitCode = scenarioExit(rows.map((row) => row.outcome), signal.aborted, securityBlocked);
  const body: Omit<ScenarioEvidence, 'digest'> = { schemaVersion: 1, kind: 'scenario-run', runId: randomBytes(16).toString('hex'), planSha256: plan.sha256,
    startedAt, finishedAt: Math.max(startedAt, now()), omitted: plan.omitted, steps: rows, exitCode,
    limitations: SCENARIO_LIMITATIONS };
  io.stdout(renderScenarioEvidence(validateScenarioEvidence({ ...body, digest: scenarioDigest(body) }), 'json'));
  return exitCode;
}
