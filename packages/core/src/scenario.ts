import { validBindingValue, safeObjectField } from './request-bindings.ts';
import { pointerTokens } from './pointer-assertion.ts';
export type ScenarioCapture = Readonly<{name:string;pointer:string;type:'string'|'integer'|'boolean';allowed:readonly string[]}>;
export type ScenarioBinding = Readonly<{variable:string;in:'path'|'query';name:string}>;
/** Bounded ordered scenario definitions. References must name earlier steps. */
export const SCENARIO_LIMIT = 8;
export const SCENARIO_TIMEOUT_MS = 120_000;
export type ScenarioStep = Readonly<{ id: string; config: string; dependsOn: readonly string[]; tags: readonly string[]; capture?:ScenarioCapture; bind?:ScenarioBinding }>;
export type Scenario = Readonly<{ schemaVersion: 1 | 2; steps: readonly ScenarioStep[] }>;
export type SelectedStep = Readonly<{ index: number; step: ScenarioStep; prerequisite: boolean }>;
export type StepOutcome = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED' | 'CANCELLED';
const token = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9-]{0,31}$/u.test(value);
function invalid(): never { throw new Error('INVALID_SCENARIO'); }
function dict(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid();
  return raw as Record<string, unknown>;
}
function tokens(raw: unknown): readonly string[] {
  if (raw === undefined) return Object.freeze([]);
  if (!Array.isArray(raw) || raw.length > SCENARIO_LIMIT || !raw.every(token) || new Set(raw).size !== raw.length) return invalid();
  return Object.freeze([...raw]);
}
export function parseScenario(raw: unknown, validPath: (value: unknown) => value is string): Scenario {
  const value = dict(raw);
  if (Object.keys(value).length !== 2 || (value.schemaVersion !== 1 && value.schemaVersion !== 2) || !Array.isArray(value.steps) ||
      value.steps.length < 1 || value.steps.length > SCENARIO_LIMIT) return invalid();
  const seen = new Set<string>();
  const captures=new Map<string,{step:string;capture:ScenarioCapture}>();
  const steps = value.steps.map((entry: unknown): ScenarioStep => {
    const step = dict(entry);
    if (Object.keys(step).some((key) => !['id', 'config', 'dependsOn', 'tags', ...(value.schemaVersion===2?['capture','bind']:[])].includes(key)) ||
        !token(step.id) || seen.has(step.id) || !validPath(step.config) || !step.config.endsWith('.json')) return invalid();
    const dependsOn = tokens(step.dependsOn), tags = tokens(step.tags);
    if (dependsOn.some((id) => !seen.has(id))) return invalid();
    let capture:ScenarioCapture|undefined,bind:ScenarioBinding|undefined;
    if(step.bind!==undefined){
      const b=dict(step.bind);
      if(Object.keys(b).length!==3||!token(b.variable)||!safeObjectField(b.name)||(b.in!=='path'&&b.in!=='query'))return invalid();
      const source=captures.get(b.variable);
      if(!source||!dependsOn.includes(source.step))return invalid();
      bind=Object.freeze({variable:b.variable,in:b.in,name:b.name});
    }
    if(step.capture!==undefined){
      const c=dict(step.capture);
      if(Object.keys(c).length!==4||!token(c.name)||!safeObjectField(c.name)||captures.has(c.name)||
        typeof c.pointer!=='string'||pointerTokens(c.pointer)===undefined||
        !pointerTokens(c.pointer)!.every(part=>safeObjectField(part)||/^(?:0|[1-9][0-9]*)$/u.test(part))||
        (c.type!=='string'&&c.type!=='integer'&&c.type!=='boolean')||!Array.isArray(c.allowed)||c.allowed.length<1||c.allowed.length>4||
        !c.allowed.every(candidate=>validBindingValue(c.type as ScenarioCapture['type'],candidate))||
        new Set(c.allowed).size!==c.allowed.length)return invalid();
      capture=Object.freeze({name:c.name,pointer:c.pointer,type:c.type,allowed:Object.freeze([...c.allowed])});
      captures.set(capture.name,{step:step.id,capture});
    }
    seen.add(step.id);
    return Object.freeze({ id: step.id, config: step.config, dependsOn, tags,...(capture?{capture}:{}),...(bind?{bind}:{}) });
  });
  return Object.freeze({ schemaVersion: value.schemaVersion, steps: Object.freeze(steps) });
}
export function selectScenario(scenario: Scenario, tag?: string, matchedIds?: ReadonlySet<string>): readonly SelectedStep[] {
  if (tag !== undefined && !token(tag)) return invalid();
  if (matchedIds && [...matchedIds].some(id => !scenario.steps.some(step => step.id === id))) return invalid();
  const matched = new Set(scenario.steps.filter(step => (tag === undefined || step.tags.includes(tag)) && (!matchedIds || matchedIds.has(step.id))).map(step => step.id));
  if (matched.size === 0) return invalid();
  const selected = new Set(matched);
  // Reverse topological order closes the selection over transitive prerequisites.
  for (const step of [...scenario.steps].reverse()) {
    if (selected.has(step.id)) for (const id of step.dependsOn) selected.add(id);
  }
  return Object.freeze(scenario.steps.flatMap((step, index) => selected.has(step.id)
    ? [Object.freeze({ index: index + 1, step, prerequisite: !matched.has(step.id) })] : []));
}
export function scenarioExit(outcomes: readonly StepOutcome[], cancelled: boolean, securityBlocked: boolean): 0 | 1 | 3 | 4 | 130 {
  if (cancelled) return 130;
  if (securityBlocked) return 4;
  if (outcomes.includes('FAIL')) return 1;
  if (outcomes.length === 0 || outcomes.some((outcome) => outcome !== 'PASS')) return 3;
  return 0;
}
