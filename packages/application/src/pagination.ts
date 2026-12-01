import { createHash,randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { executeDeclaredAssertions } from '../../adapters/src/http-assertions.ts';
import { recordRun } from '../../adapters/src/run-evidence.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import { safePagePointer,evaluatePage } from '../../core/src/page-assertions.ts';
import type { PageRule,PageVerdict } from '../../core/src/page-assertions.ts';
import { safeBindingName,validBindingValue } from '../../core/src/request-bindings.ts';
import { prepareCliConfig,cliExecutionPlan,workspaceRelative } from './local-request-config.ts';
import type { PreparedConfig } from './local-request-config.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
type IO=Readonly<{stdout:(s:string)=>void;stderr:(s:string)=>void}>;
type Step=Readonly<{prepared:PreparedConfig;plan:ExecutionPlan;rule:PageRule}>;
const hash=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
function invalid():never{throw new Error('INVALID_PAGINATION');}
function obj(raw:unknown):Record<string,unknown>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid();return raw as Record<string,unknown>;
}
function exact(row:Record<string,unknown>,keys:string[]){if(Object.keys(row).length!==keys.length||keys.some(key=>!Object.hasOwn(row,key)))invalid();}
export async function preparePagination(root:string,path:string,createdAt:number){
  if(!workspaceRelative(path)||!path.endsWith('.json'))return invalid();
  const source=await readWorkspaceText(root,resolve(root,path),32768);
  const raw=obj(parseBoundedControlJson(source.text,32768));
  exact(raw,['schemaVersion','items','id','next','cursorParam','limitParam','limit','pages',...(raw.filter===undefined?[]:['filter'])]);
  const {items,id,next,cursorParam,limitParam,limit}=raw;
  if(raw.schemaVersion!==1||!safePagePointer(items)||!safePagePointer(id)||!safePagePointer(next)||
    !safeBindingName(cursorParam)||!safeBindingName(limitParam)||cursorParam===limitParam||
    typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>32||
    !Array.isArray(raw.pages)||raw.pages.length<2||raw.pages.length>8)return invalid();
  let filter:PageRule['filter'],filterParam:string|undefined;
  if(raw.filter!==undefined){
    const v=obj(raw.filter);exact(v,['pointer','param','value']);
    if(!safePagePointer(v.pointer)||!safeBindingName(v.param)||v.param===cursorParam||v.param===limitParam||!validBindingValue('string',v.value))return invalid();
    filter=Object.freeze({pointer:v.pointer,value:v.value});filterParam=v.param;
  }
  const steps:Step[]=[],ids=new Set<string>(),cursors=new Set<string>();
  let cursor:string|null=null;
  for(const [index,value] of raw.pages.entries()){
    const page=obj(value);exact(page,['config','expectedIds','expectedNext']);
    if(!workspaceRelative(page.config)||!Array.isArray(page.expectedIds)||page.expectedIds.length>limit||
      !page.expectedIds.every(id=>validBindingValue('string',id))||
      (index<raw.pages.length-1?!validBindingValue('string',page.expectedNext)||page.expectedIds.length===0:page.expectedNext!==null))return invalid();
    for(const value of page.expectedIds){if(ids.has(value))return invalid();ids.add(value);}
    if(typeof page.expectedNext==='string'){if(cursors.has(page.expectedNext))return invalid();cursors.add(page.expectedNext);}
    const prepared=await prepareCliConfig(root,page.config),plan=cliExecutionPlan(prepared,createdAt),r=plan.request;
    const query=(name:string)=>r.bindings?.find(b=>b.in==='query'&&b.name===name&&b.serialization===undefined)?.value;
    const binding=r.bindings?.find(b=>b.in==='query'&&b.name===cursorParam);
    if(r.method!=='GET'||r.statusExpectation!=='200'||query(limitParam)!==String(limit)||
      (cursor===null?binding!==undefined:query(cursorParam)!==cursor)||filterParam&&query(filterParam)!==filter?.value||
      (steps.length>0&&(plan.baseUrl!==steps[0].plan.baseUrl||r.operationId!==steps[0].plan.request.operationId||r.contractSha256!==steps[0].plan.request.contractSha256||
        JSON.stringify((r.bindings??[]).filter(b=>!(b.in==='query'&&b.name===cursorParam)))!==JSON.stringify((steps[0].plan.request.bindings??[]).filter(b=>!(b.in==='query'&&b.name===cursorParam))))))return invalid();
    const rule:PageRule=Object.freeze({items,id,next,expectedIds:Object.freeze([...page.expectedIds]),expectedNext:page.expectedNext as string|null,...(filter?{filter}:{})});
    steps.push(Object.freeze({prepared,plan,rule}));cursor=rule.expectedNext;
  }
  const sha256=hash(JSON.stringify([1,root,source.source,hash(source.text),createdAt,steps.map(s=>s.plan.sha256)]));
  return Object.freeze({steps:Object.freeze(steps),sha256,createdAt,expiresAt:steps[0].plan.expiresAt,expectedCount:ids.size});
}
export async function paginationCommand(command:string,values:ReadonlyMap<string,string>,root:string,io:IO,signal:AbortSignal,now:()=>number,allowed:()=>boolean=()=>true){
  const fail=(code:number,reason:string)=>{io.stderr('Contractivo: '+reason+'\n');return code;};
  const path=values.get('config'),run=command==='pagination-run',raw=values.get('created-at')??'',approval=values.get('approve');
  if(!workspaceRelative(path))return fail(2,'INVALID_PAGINATION_PATH');
  if(run&&(!values.has('allow-network')||!values.has('json')||!/^(?:0|[1-9]\d{0,15})$/u.test(raw)||!approval||!/^[a-f0-9]{64}$/u.test(approval)))return fail(4,'EXPLICIT_APPROVAL_REQUIRED');
  let plan:Awaited<ReturnType<typeof preparePagination>>;
  try{plan=await preparePagination(root,path,run?Number(raw):now());}catch{return fail(2,'INVALID_PAGINATION');}
  if(signal.aborted)return fail(130,'CANCELLED');
  const current=()=>allowed()&&now()>=plan.createdAt&&now()<plan.expiresAt;
  if(!allowed())return fail(4,'CONTEXT_CHANGED');
  if(!run){io.stdout(JSON.stringify({schemaVersion:1,kind:'pagination-plan-review',planSha256:plan.sha256,createdAt:plan.createdAt,expiresAt:plan.expiresAt,requestCount:plan.steps.length,expectedCount:plan.expectedCount,review:'Inspect exact page configs, expected ordered IDs, filter and cursor chain.'},null,2)+'\n');return 0;}
  if(!current()||approval!==plan.sha256)return fail(4,'STALE_APPROVAL');
  const startedAt=now(),deadline=AbortSignal.timeout(120000),combined=AbortSignal.any([signal,deadline]);
  const rows:{index:number;outcome:string;reason:string;evidence?:RunEvidence}[]=[];
  let blocked=false;
  for(const [index,step] of plan.steps.entries()){
    let outcome='BLOCKED',reason='previousPageNotPassed',evidence:RunEvidence|undefined;
    if(signal.aborted){outcome='CANCELLED';reason='cancelled';}
    else if(!current()||blocked){blocked=true;reason='staleApproval';}
    else if(deadline.aborted){reason='runTimeout';}
    else if(rows.every(row=>row.outcome==='PASS')){
      let fresh:Awaited<ReturnType<typeof preparePagination>>|undefined;
      try{fresh=await preparePagination(root,path,plan.createdAt);}catch{/* fail closed */}
      if(signal.aborted){outcome='CANCELLED';reason='cancelled';}
      else if(!fresh||fresh.sha256!==approval||!current()){blocked=true;reason='staleApproval';}
      else if(deadline.aborted){reason='runTimeout';}
      else{
        let observed:PageVerdict={outcome:'INCONCLUSIVE',reason:'pageNotObserved'};
        const started=now();
        const result=await executeDeclaredAssertions(fresh.steps[index].prepared.inventory,step.plan,combined,undefined,undefined,(observation,types,body)=>{
          if(observation.outcome==='observed'&&observation.status===200&&body.byteLength===observation.bytes&&types.length===1&&
            /^\s*application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)\s*(?:;\s*charset\s*=\s*(?:utf-8|"utf-8")\s*)?$/iu.test(types[0])){
            try{observed=evaluatePage(step.rule,new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(body));}catch{/* not observed */}
          }
        });
        evidence=recordRun(step.plan,result,started,Math.max(started,now()),randomBytes(32)).report;
        const gate=strictEvidenceGate(evidence);if(gate.exitCode===4)blocked=true;
        outcome=signal.aborted?'CANCELLED':deadline.aborted?'INCONCLUSIVE':gate.exitCode===0?observed.outcome:gate.exitCode===1?'FAIL':gate.exitCode===4?'BLOCKED':'INCONCLUSIVE';
        reason=signal.aborted?'cancelled':deadline.aborted?'runTimeout':gate.exitCode===0?observed.reason:gate.reason;
      }
    }
    rows.push({index:index+1,outcome,reason,...(evidence?{evidence}:{})});
  }
  const exitCode=signal.aborted?130:blocked?4:rows.some(row=>row.outcome==='FAIL')?1:rows.every(row=>row.outcome==='PASS')?0:3;
  const body={schemaVersion:1,kind:'pagination-verification',runId:randomBytes(16).toString('hex'),planSha256:plan.sha256,startedAt,finishedAt:Math.max(startedAt,now()),pages:rows,expectedCount:plan.expectedCount,exitCode,limitations:['explicit stable synthetic dataset; exact ordered IDs and reviewed cursors','no arbitrary cursor following or raw response retention']};
  io.stdout(JSON.stringify({...body,digest:hash(JSON.stringify(body))},null,2)+'\n');return exitCode;
}
