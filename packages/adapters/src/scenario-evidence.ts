import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { parseBoundedControlJson } from './bounded-json.ts';
import { validateEvidence } from './evidence-validation.ts';
import { readWorkspaceText } from './workspace-text.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import { SCENARIO_LIMIT, scenarioExit } from '../../core/src/scenario.ts';
import type { StepOutcome } from '../../core/src/scenario.ts';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import type { EvidenceFormat } from './run-evidence.ts';

export const SCENARIO_EVIDENCE_LIMIT = 131072;
export const SCENARIO_LIMITATIONS = Object.freeze(['read-only synthetic loopback', 'no dynamic variables or cleanup', 'digest does not authenticate provenance']);
export const DYNAMIC_SCENARIO_LIMITATIONS=Object.freeze(['read-only synthetic loopback','finite reviewed variable candidates; values not retained','no cleanup or arbitrary interpolation','digest does not authenticate provenance']);
export type ScenarioEvidenceRow = Readonly<{ index: number; outcome: StepOutcome; reason: string; evidence?: RunEvidence }>;
export type ScenarioEvidence = Readonly<{ schemaVersion: 1 | 2; kind: 'scenario-run'; runId: string; planSha256: string; startedAt: number; finishedAt: number;
  omitted: readonly number[]; steps: readonly ScenarioEvidenceRow[]; exitCode: 0 | 1 | 3 | 4 | 130; limitations: readonly string[]; digest: string }>;
type Dict = Record<string, unknown>;
function invalid(): never { throw new Error('INVALID_SCENARIO_EVIDENCE'); }
function object(raw: unknown): Dict {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) return invalid();
  return raw as Dict;
}
function exact(raw: Dict, keys: readonly string[]) {
  if (Object.keys(raw).length !== keys.length || keys.some(key => !Object.hasOwn(raw,key))) invalid();
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return invalid();
  return value;
}
function hex(value: unknown, length: number): string {
  if (typeof value !== 'string' || value.length !== length || !/^[a-f0-9]+$/u.test(value)) return invalid();
  return value;
}
export function scenarioDigest(body: Omit<ScenarioEvidence, 'digest'>): string {
  return createHash('sha256').update(JSON.stringify(body),'utf8').digest('hex');
}
const outcomes: readonly StepOutcome[] = ['PASS','FAIL','INCONCLUSIVE','BLOCKED','CANCELLED'];
function rowOf(raw: unknown, started: number, finished: number, dynamic:boolean): ScenarioEvidenceRow {
  const item = object(raw), hasEvidence = Object.hasOwn(item,'evidence');
  exact(item, hasEvidence ? ['index','outcome','reason','evidence'] : ['index','outcome','reason']);
  const index = integer(item.index,1,SCENARIO_LIMIT);
  if (typeof item.outcome !== 'string' || !(outcomes as readonly string[]).includes(item.outcome) || typeof item.reason !== 'string') return invalid();
  const outcome = item.outcome as StepOutcome, reason = item.reason;
  if (!hasEvidence) {
    const allowed: Record<string, readonly StepOutcome[]> = { cancelled:['CANCELLED'], runTimeout:['BLOCKED'], staleApproval:['BLOCKED'], dependencyNotPassed:['BLOCKED'], operationalError:['INCONCLUSIVE'],...(dynamic?{variableUnavailable:['BLOCKED'] as const}:{}) };
    if (!Object.hasOwn(allowed,reason) || !allowed[reason].includes(outcome)) return invalid();
    return Object.freeze({index,outcome,reason});
  }
  const evidence = validateEvidence(item.evidence);
  if (evidence.startedAt < started || evidence.finishedAt > finished || !['GET','HEAD'].includes(evidence.method)) return invalid();
  const gate = strictEvidenceGate(evidence);
  const expected: StepOutcome = gate.exitCode === 0 ? 'PASS' : gate.exitCode === 1 ? 'FAIL' : gate.exitCode === 4 ? 'BLOCKED' : 'INCONCLUSIVE';
  if (!((reason === gate.reason && outcome === expected) || (reason === 'cancelled' && outcome === 'CANCELLED') ||
        (reason === 'runTimeout' && outcome === 'INCONCLUSIVE') || (dynamic&&gate.exitCode===0&&((reason==='captureUnavailable'&&outcome==='INCONCLUSIVE')||(reason==='capturedReviewedValue'&&outcome==='PASS'))))) return invalid();
  return Object.freeze({index,outcome,reason,evidence});
}
/** Validate canonical nested reports, index partition, ordering, digest and conservative aggregate status. */
export function validateScenarioEvidence(raw: unknown): ScenarioEvidence {
  const item = object(raw);
  exact(item,['schemaVersion','kind','runId','planSha256','startedAt','finishedAt','omitted','steps','exitCode','limitations','digest']);
  if ((item.schemaVersion !== 1 && item.schemaVersion !== 2) || item.kind !== 'scenario-run' || !Array.isArray(item.steps) || !item.steps.length ||
      item.steps.length > SCENARIO_LIMIT || !Array.isArray(item.omitted) || item.omitted.length > SCENARIO_LIMIT ||
      JSON.stringify(item.limitations) !== JSON.stringify(item.schemaVersion===2?DYNAMIC_SCENARIO_LIMITATIONS:SCENARIO_LIMITATIONS)) return invalid();
  const startedAt = integer(item.startedAt,0,8640000000000000), finishedAt = integer(item.finishedAt,startedAt,8640000000000000);
  const steps = Object.freeze(item.steps.map((raw: unknown) => rowOf(raw,startedAt,finishedAt,item.schemaVersion===2)));
  const omitted = Object.freeze(item.omitted.map((raw: unknown) => integer(raw,1,SCENARIO_LIMIT)));
  const ids = [...steps.map(row=>row.index),...omitted].sort((a,b)=>a-b);
  if (ids.length > SCENARIO_LIMIT || ids.some((id,index)=>id!==index+1) ||
      steps.some((row,i)=>i>0 && row.index<=steps[i-1].index) || omitted.some((id,i)=>i>0 && id<=omitted[i-1])) return invalid();
  const nested = steps.flatMap(row=>row.evidence ? [row.evidence] : []);
  if (new Set(nested.map(row=>row.runId)).size !== nested.length ||
      nested.some((row,i)=>i>0 && row.startedAt<nested[i-1].finishedAt)) return invalid();
  const cancelled = steps.some(row=>row.outcome==='CANCELLED');
  const blocked = steps.some(row=>row.reason==='staleApproval' || row.evidence?.executionStatus==='blocked');
  const expected = scenarioExit(steps.map(row=>row.outcome),cancelled,blocked);
  // Cancellation may arrive after the final step; it must never upgrade a gate to PASS.
  if (item.exitCode !== expected && item.exitCode !== 130) return invalid();
  const exitCode = item.exitCode as ScenarioEvidence['exitCode'];
  const body: Omit<ScenarioEvidence,'digest'> = Object.freeze({schemaVersion:item.schemaVersion,kind:'scenario-run',runId:hex(item.runId,32),
    planSha256:hex(item.planSha256,64),startedAt,finishedAt,omitted,steps,exitCode,limitations:item.schemaVersion===2?DYNAMIC_SCENARIO_LIMITATIONS:SCENARIO_LIMITATIONS});
  const digest = hex(item.digest,64);
  if (scenarioDigest(body)!==digest) return invalid();
  return Object.freeze({...body,digest});
}
export function parseScenarioEvidence(input: string): ScenarioEvidence {
  return validateScenarioEvidence(parseBoundedControlJson(input,SCENARIO_EVIDENCE_LIMIT));
}
export async function importScenarioEvidence(root: string, path: string): Promise<ScenarioEvidence> {
  if (extname(path)!=='.json') return invalid();
  return parseScenarioEvidence((await readWorkspaceText(root,path,SCENARIO_EVIDENCE_LIMIT)).text);
}
const xml = (value: string) => value.replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]!);
export function renderScenarioEvidence(input: ScenarioEvidence, format: EvidenceFormat): string {
  const report = validateScenarioEvidence(input);
  if (format==='json') return JSON.stringify(report,null,2)+'\n';
  if (format==='markdown') return ['# Contractivo — scenario evidence','', '- Run: '+report.runId,'- Plan SHA-256: '+report.planSha256,
    '- Digest: '+report.digest,'- Exit code: '+report.exitCode,'- Omitted: '+(report.omitted.join(', ')||'none'),'',
    '| Step | Outcome | Reason | Evidence digest |','| --- | --- | --- | --- |',
    ...report.steps.map(row=>'| '+row.index+' | '+row.outcome+' | '+row.reason+' | '+(row.evidence?.digest??'—')+' |'),
    '',...report.steps.flatMap(row=>row.evidence ? ['## Step '+row.index,'','| Assertion | Verdict | Reason |','| --- | --- | --- |',
      ...row.evidence.results.map(assertion=>'| '+assertion.id+' | '+assertion.verdict+' | '+assertion.reason+' |'),''] : []),
    'Limitations: '+report.limitations.join('; '),''].join('\n');
  if (format!=='junit') return invalid();
  // Step-level JUnit: omitted steps are explicit skips; blocked/inconclusive are errors, never passes.
  const failures=report.steps.filter(row=>row.outcome==='FAIL').length;
  const errors=report.steps.filter(row=>!['PASS','FAIL'].includes(row.outcome)).length;
  const cases=report.steps.map(row=>'<testcase classname="contractivo.scenario" name="step-'+row.index+'">'+
    (row.outcome==='PASS'?'':row.outcome==='FAIL'?'<failure message="'+xml(row.reason)+'"/>':'<error message="'+xml(row.reason)+'"/>')+'</testcase>');
  for(const index of report.omitted) cases.push('<testcase classname="contractivo.scenario" name="step-'+index+'"><skipped message="not selected"/></testcase>');
  const terminal=report.exitCode!==0 && failures===0 && errors===0 ? 1 : 0;
  if(terminal) cases.push('<testcase classname="contractivo.scenario" name="termination"><error message="nonzero scenario exit"/></testcase>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="contractivo-scenario" tests="'+cases.length+'" failures="'+failures+'" errors="'+(errors+terminal)+'" skipped="'+report.omitted.length+'">\n'+
    '<properties><property name="digest" value="'+report.digest+'"/><property name="exitCode" value="'+report.exitCode+'"/></properties>\n'+cases.join('\n')+'\n</testsuite>\n';
}
