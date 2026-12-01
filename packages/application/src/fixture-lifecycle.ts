import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { executeDeclaredAssertions } from '../../adapters/src/http-assertions.ts';
import { recordRun } from '../../adapters/src/run-evidence.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import { prepareCliConfig,cliExecutionPlan,workspaceRelative } from './local-request-config.ts';
import type { PreparedConfig } from './local-request-config.ts';

const phases=['precondition','create','verify','cleanup','absence'] as const;
const replayPhases=['precondition','effectBefore','create','verify','effectFirst','replay','effectAfter','cleanup','absence','effectCleanup'] as const;
const transitionPhases=['precondition','create','verify','update','verifyUpdated','reject','verifyUnchanged','cleanup','absence'] as const;
type Phase=typeof replayPhases[number]|typeof transitionPhases[number];
type Step=Readonly<{phase:Phase;prepared:PreparedConfig;plan:ExecutionPlan}>;
type Row=Readonly<{phase:Phase;outcome:'PASS'|'FAIL'|'INCONCLUSIVE'|'BLOCKED'|'CANCELLED';reason:string;evidence?:RunEvidence}>;
type IO=Readonly<{stdout:(value:string)=>void;stderr:(value:string)=>void}>;
const hash=(input:string)=>createHash('sha256').update(input,'utf8').digest('hex');
/** 204 suppresses body delivery at the HTTP parser. Never change the nested strict
 * evidence; a fixture-specific cleanup conclusion requires independent absence. */
function cleanupAwaitingAbsence(step:Step,evidence:RunEvidence):boolean {
  return step.phase==='cleanup'&&step.plan.request.method==='DELETE'&&step.plan.request.statusExpectation==='204'&&
    evidence.method==='DELETE'&&evidence.executionStatus==='completed'&&evidence.observation.outcome==='observed'&&
    evidence.observation.status===204&&evidence.observation.bytes===0&&
    evidence.results.some(row=>row.id==='declared-status'&&row.verdict==='PASS')&&
    evidence.results.some(row=>row.id==='manual-status'&&row.verdict==='PASS')&&
    evidence.results.some(row=>row.id==='declared-body'&&row.verdict==='SKIP'&&row.reason==='protocolExcluded')&&
    evidence.results.every(row=>row.verdict==='PASS'||(row.verdict==='SKIP'&&
      (row.reason==='noExpectation'||(row.id==='declared-body'&&row.reason==='protocolExcluded'))));
}
export async function prepareFixture(root:string,path:string,createdAt:number){
  if(!workspaceRelative(path)||!path.endsWith('.json'))throw new Error('INVALID_FIXTURE');
  const source=await readWorkspaceText(root,resolve(root,path),32768);
  const raw=parseBoundedControlJson(source.text,32768);
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('INVALID_FIXTURE');
  const item=raw as Record<string,unknown>;
  const replay=item.schemaVersion===2,transition=item.schemaVersion===3;
  const sequence=replay?replayPhases:transition?transitionPhases:phases;
  const fields=sequence.filter(phase=>phase!=='replay'&&phase!=='verifyUnchanged');
  if(Object.keys(item).length!==fields.length+2||(!replay&&!transition&&item.schemaVersion!==1)||item.disposable!==true||
     Object.keys(item).some(key=>!['schemaVersion','disposable',...fields].includes(key as Phase)))throw new Error('INVALID_FIXTURE');
  const steps:Step[]=[];
  for(const phase of sequence){
    const config=item[phase==='replay'?'create':phase==='verifyUnchanged'?'verifyUpdated':phase];
    if(!workspaceRelative(config))throw new Error('INVALID_FIXTURE');
    const prepared=await prepareCliConfig(root,config,true,undefined,transition&&phase==='reject');
    steps.push(Object.freeze({phase,prepared,plan:cliExecutionPlan(prepared,createdAt)}));
  }
  const request=(phase:Phase)=>steps.find(step=>step.phase===phase)!.plan.request;
  const pre=request('precondition'),create=request('create'),verify=request('verify'),cleanup=request('cleanup'),absence=request('absence');
  if(pre.method!=='GET'||pre.statusExpectation!=='404'||create.method!=='POST'||!['200','201'].includes(create.statusExpectation??'')||
    verify.method!=='GET'||verify.statusExpectation!=='200'||cleanup.method!=='DELETE'||!['204','200','404'].includes(cleanup.statusExpectation??'')||
    absence.method!=='GET'||absence.statusExpectation!=='404'||pre.url!==verify.url||pre.url!==cleanup.url||pre.url!==absence.url||
    steps.some(step=>step.plan.baseUrl!==steps[0].plan.baseUrl||step.plan.request.contractSha256!==pre.contractSha256))throw new Error('INVALID_FIXTURE_POLICY');
  if(replay){
    const key=create.bindings?.find(binding=>binding.in==='header'&&binding.name==='x-contractivo-test-idempotency-key');
    const effects=['effectBefore','effectFirst','effectAfter','effectCleanup'] as const;
    const baseline=request('effectBefore');
    const count=baseline.pointerExpectations?.[0];
    if(!key||!count||count.pointer===''||count.operator!=='equals'||count.operand!=='0'||
      steps.find(step=>step.phase==='create')!.plan.sha256!==steps.find(step=>step.phase==='replay')!.plan.sha256||
      effects.some(phase=>{
        const effect=request(phase),expectation=effect.pointerExpectations?.[0];
        return effect.method!=='GET'||effect.statusExpectation!=='200'||effect.url!==baseline.url||
          JSON.stringify(effect.bindings??[])!==JSON.stringify(baseline.bindings??[])||
          !expectation||expectation.pointer!==count.pointer||expectation.operator!=='equals'||
          expectation.operand!==(phase==='effectBefore'||phase==='effectCleanup'?'0':'1');
      }))throw new Error('INVALID_REPLAY_POLICY');
  }
  if(transition){
    const update=request('update'),reject=request('reject'),updated=request('verifyUpdated');
    const first=verify.pointerExpectations?.[0],after=updated.pointerExpectations?.[0];
    if(!['PUT','PATCH'].includes(update.method)||reject.method!==update.method||update.url!==verify.url||reject.url!==verify.url||
      JSON.stringify(update.bindings??[])!==JSON.stringify(reject.bindings??[])||update.jsonBody===reject.jsonBody||
      update.statusExpectation!=='200'||!['400','409','422'].includes(reject.statusExpectation??'')||!reject.pointerExpectations?.length||
      updated.method!=='GET'||updated.statusExpectation!=='200'||updated.url!==verify.url||
      JSON.stringify(updated.bindings??[])!==JSON.stringify(verify.bindings??[])||
      !first||!after||first.pointer===''||first.pointer!==after.pointer||first.operator!=='equals'||after.operator!=='equals'||first.operand===after.operand||
      !first.operand||!after.operand||!/^"[A-Za-z0-9_-]{1,64}"$/u.test(first.operand)||!/^"[A-Za-z0-9_-]{1,64}"$/u.test(after.operand))throw new Error('INVALID_TRANSITION_POLICY');
  }
  const sha256=hash(JSON.stringify([replay?2:transition?3:1,root,source.source,hash(source.text),createdAt,steps.map(step=>[step.phase,step.plan.sha256])]));
  return Object.freeze({steps:Object.freeze(steps),sha256,createdAt,expiresAt:steps[0].plan.expiresAt,replay,transition});
}
export async function fixtureCommand(command:string,values:ReadonlyMap<string,string>,root:string,io:IO,signal:AbortSignal,now:()=>number,allowed:()=>boolean=()=>true){
  const fail=(code:number,reason:string)=>{io.stderr('Contractivo: '+reason+'\n');return code;};
  const path=values.get('config');
  if(!workspaceRelative(path))return fail(2,'INVALID_FIXTURE_PATH');
  const run=command==='fixture-run',raw=values.get('created-at')??'',approved=values.get('approve')??'';
  if(run&&(!values.has('allow-network')||!values.has('allow-mutation')||!values.has('confirm-cleanup')||
    !values.has('json')||!/^(?:0|[1-9]\d{0,15})$/u.test(raw)||!(/^[a-f0-9]{64}$/u.test(approved))))return fail(4,'EXPLICIT_FIXTURE_APPROVAL_REQUIRED');
  let prepared:Awaited<ReturnType<typeof prepareFixture>>;
  try{prepared=await prepareFixture(root,path,run?Number(raw):now());}catch{return fail(2,'INVALID_FIXTURE');}
  if(signal.aborted)return fail(130,'CANCELLED');
  if(!allowed())return fail(4,'CONTEXT_CHANGED');
  if(!run){
    io.stdout(JSON.stringify({schemaVersion:1,kind:'fixture-plan-review',planSha256:prepared.sha256,createdAt:prepared.createdAt,expiresAt:prepared.expiresAt,
      requestCount:prepared.steps.length,steps:prepared.steps.map(step=>({phase:step.phase,method:step.plan.request.method,planSha256:step.plan.sha256})),
      review:'Review all five exact configs and contract. Confirm disposable resource, matching create and cleanup resource, and residual risk.'},null,2)+'\n');
    return 0;
  }
  const current=()=>allowed()&&now()>=prepared.createdAt&&now()<prepared.expiresAt;
  if((prepared.replay&&!values.has('confirm-replay'))||(prepared.transition&&!values.has('confirm-transition'))||approved!==prepared.sha256||!current())return fail(4,'STALE_OR_ALTERED_APPROVAL');
  const startedAt=now(),deadline=AbortSignal.timeout(120000),combined=AbortSignal.any([signal,deadline]);
  const rows:Row[]=[];
  let attempted=false,blocked=false,precondition=false,absenceConfirmed=false;
  const passed=(phase:Phase)=>rows.some(row=>row.phase===phase&&row.outcome==='PASS');
  for(const step of prepared.steps){
    const phase=step.phase;
    let row:Row;
    if(signal.aborted)row={phase,outcome:'CANCELLED',reason:'cancelled'};
    else if(blocked||!current()){blocked=true;row={phase,outcome:'BLOCKED',reason:'staleApproval'};}
    else if(deadline.aborted)row={phase,outcome:'BLOCKED',reason:'runTimeout'};
    else if(phase!=='precondition'&&(!precondition||
      (phase==='create'&&prepared.replay&&!passed('effectBefore'))||
      (phase==='replay'&&(!passed('create')||!passed('verify')||!passed('effectFirst')))||
      (phase==='effectAfter'&&!passed('replay'))||
      (phase==='update'&&(!passed('create')||!passed('verify')))||
      (phase==='verifyUpdated'&&!passed('update'))||
      (phase==='reject'&&!passed('verifyUpdated'))||
      (phase==='verifyUnchanged'&&!passed('verifyUpdated'))||
      (!['create','effectBefore'].includes(phase)&&!attempted)))row={phase,outcome:'BLOCKED',reason:'preconditionNotPassed'};
    else {
      let fresh:Awaited<ReturnType<typeof prepareFixture>>|undefined;
      try{fresh=await prepareFixture(root,path,prepared.createdAt);}catch{/* fail closed */}
      if(signal.aborted)row={phase,outcome:'CANCELLED',reason:'cancelled'};
      else if(deadline.aborted)row={phase,outcome:'BLOCKED',reason:'runTimeout'};
      else if(!fresh||fresh.sha256!==approved||!current()){blocked=true;row={phase,outcome:'BLOCKED',reason:'staleApproval'};}
      else{
        const next=fresh.steps.find(candidate=>candidate.phase===phase)!;
        if(phase==='create')attempted=true;
        const start=now();
        try{
          const result=await executeDeclaredAssertions(next.prepared.inventory,step.plan,combined);
          const evidence=recordRun(step.plan,result,start,Math.max(start,now()),randomBytes(32)).report;
          const gate=strictEvidenceGate(evidence);
          if(gate.exitCode===4)blocked=true;
          const outcome=signal.aborted?'CANCELLED':deadline.aborted?'INCONCLUSIVE':gate.exitCode===0?'PASS':gate.exitCode===1?'FAIL':gate.exitCode===4?'BLOCKED':'INCONCLUSIVE';
          row={phase,outcome,reason:signal.aborted?'cancelled':deadline.aborted?'runTimeout':gate.exitCode===3&&cleanupAwaitingAbsence(step,evidence)?'cleanupAwaitingAbsence':gate.reason,evidence};
        }catch{row={phase,outcome:'INCONCLUSIVE',reason:'operationalError'};}
      }
    }
    if(phase==='precondition')precondition=row.outcome==='PASS';
    if(phase==='absence')absenceConfirmed=row.outcome==='PASS';
    rows.push(row);
  }
  // Resolve only this explicit fixture policy, and only after the separate GET 404
  // passed. The underlying single-request evidence stays INCONCLUSIVE.
  if(absenceConfirmed&&!signal.aborted&&!blocked){
    const index=rows.findIndex(row=>row.phase==='cleanup'&&row.outcome==='INCONCLUSIVE'&&row.reason==='cleanupAwaitingAbsence');
    if(index>=0)rows[index]=Object.freeze({...rows[index],outcome:'PASS',reason:'cleanupStatusAndAbsenceObserved'});
  }
  const clean=absenceConfirmed&&(!prepared.replay||passed('effectCleanup'));
  const residue=attempted?(clean?'absence-observed':'unknown'):'not-created-by-run';
  const exitCode=signal.aborted?130:blocked?4:rows.some(row=>row.outcome==='FAIL')?1:rows.every(row=>row.outcome==='PASS')&&clean?0:3;
  const body={schemaVersion:1,kind:prepared.replay?'idempotency-lifecycle':prepared.transition?'transition-lifecycle':'fixture-lifecycle',runId:randomBytes(16).toString('hex'),planSha256:prepared.sha256,startedAt,finishedAt:Math.max(startedAt,now()),
    steps:rows,residue,exitCode,limitations:['static synthetic resource; matching create and cleanup attested by operator','cleanup attempted once only after create attempt and valid context','absence observation does not prove internal rollback','DELETE 204 does not verify wire body; cleanup outcome requires separate absence observation',...(prepared.replay?['exactly one explicitly approved replay; count observed before, after first, after replay and after cleanup; operator attests effect scope']:[]),...(prepared.transition?['explicit initial and updated states; rejected transition followed by identical independent read; no internal-state claim']:[])]};
  io.stdout(JSON.stringify({...body,digest:hash(JSON.stringify(body))},null,2)+'\n');
  return exitCode;
}
