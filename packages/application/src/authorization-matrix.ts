import { createHash,randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { executeDeclaredAssertions } from '../../adapters/src/http-assertions.ts';
import { recordRun } from '../../adapters/src/run-evidence.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import { validAlias,validTestIdentity,validTestToken } from '../../core/src/test-identity.ts';
import type { TestSecretResolver } from '../../core/src/test-identity.ts';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import { prepareCliConfig,cliExecutionPlan,workspaceRelative } from './local-request-config.ts';
import type { PreparedConfig } from './local-request-config.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
type IO=Readonly<{stdout:(value:string)=>void;stderr:(value:string)=>void}>;
type Actor=Readonly<{alias:string;role:string;tenant:string}>;
type MatrixCase=Readonly<{id:string;identity:string;owner:string;config:string;expect:'allow'|'deny'}>;
type MatrixStep=Readonly<{item:MatrixCase;prepared:PreparedConfig;plan:ExecutionPlan;kind:'owner'|'rbac'|'crossTenant'|'anonymous'|'crossOwner'}>;
const hash=(input:string)=>createHash('sha256').update(input,'utf8').digest('hex');
function invalid():never{throw new Error('INVALID_AUTHORIZATION_MATRIX');}
function obj(raw:unknown):Record<string,unknown>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid();return raw as Record<string,unknown>;
}
function exact(raw:Record<string,unknown>,keys:readonly string[]){
  if(Object.keys(raw).length!==keys.length||keys.some(key=>!Object.hasOwn(raw,key)))invalid();
}
export async function prepareAuthorizationMatrix(root:string,path:string,createdAt:number){
  if(!workspaceRelative(path)||!path.endsWith('.json'))return invalid();
  const source=await readWorkspaceText(root,resolve(root,path),32768),item=obj(parseBoundedControlJson(source.text,32768));
  exact(item,['schemaVersion','scheme','identities','cases']);
  const scheme=item.scheme;
  if(item.schemaVersion!==1||typeof scheme!=='string'||!validTestIdentity({scheme,alias:'anonymous'})||
     !Array.isArray(item.identities)||item.identities.length<2||item.identities.length>4||
     !Array.isArray(item.cases)||item.cases.length<3||item.cases.length>8)return invalid();
  const actors=new Map<string,Actor>();
  for(const raw of item.identities){
    const actor=obj(raw);exact(actor,['alias','role','tenant']);
    if(!validAlias(actor.alias)||actor.alias==='anonymous'||actors.has(actor.alias)||!validAlias(actor.role)||!validAlias(actor.tenant))return invalid();
    actors.set(actor.alias,Object.freeze({alias:actor.alias,role:actor.role,tenant:actor.tenant}));
  }
  const steps:MatrixStep[]=[],seen=new Set<string>();
  for(const raw of item.cases){
    const row=obj(raw);exact(row,['id','identity','owner','config','expect']);
    if(!validAlias(row.id)||seen.has(row.id)||!validAlias(row.identity)||!validAlias(row.owner)||!actors.has(row.owner)||
      (row.identity!=='anonymous'&&!actors.has(row.identity))||!workspaceRelative(row.config)||(row.expect!=='allow'&&row.expect!=='deny'))return invalid();
    const entry:MatrixCase=Object.freeze({id:row.id,identity:row.identity,owner:row.owner,config:row.config,expect:row.expect});
    const prepared=await prepareCliConfig(root,entry.config,false,{scheme,alias:entry.identity});
    const plan=cliExecutionPlan(prepared,createdAt),request=plan.request;
    if(steps.length&&(plan.baseUrl!==steps[0].plan.baseUrl||request.contractSha256!==steps[0].plan.request.contractSha256))return invalid();
    const ownerControl=steps.find(step=>step.item.expect==='allow'&&step.item.identity===entry.owner&&step.plan.request.url===request.url&&step.plan.request.method===request.method);
    const ownControl=steps.find(step=>step.item.expect==='allow'&&step.item.identity===entry.identity);
    let kind:MatrixStep['kind']='owner';
    if(entry.expect==='allow'){
      if(entry.identity!==entry.owner||request.statusExpectation!=='200')return invalid();
    }else{
      if(!ownerControl||entry.identity===entry.owner||(entry.identity!=='anonymous'&&!ownControl)||
        !(entry.identity==='anonymous'?['401','403','404']:['403','404']).includes(request.statusExpectation??''))return invalid();
      kind=entry.identity==='anonymous'?'anonymous':actors.get(entry.identity)!.tenant!==actors.get(entry.owner)!.tenant?'crossTenant':
        actors.get(entry.identity)!.role!==actors.get(entry.owner)!.role?'rbac':'crossOwner';
    }
    seen.add(entry.id);steps.push(Object.freeze({item:entry,prepared,plan,kind}));
  }
  if(!steps.some(step=>step.item.expect==='deny')||[...actors.keys()].some(alias=>!steps.some(step=>step.item.identity===alias&&step.item.expect==='allow')))return invalid();
  const sha256=hash(JSON.stringify([1,root,source.source,hash(source.text),createdAt,steps.map(step=>step.plan.sha256)]));
  return Object.freeze({steps:Object.freeze(steps),sha256,createdAt,expiresAt:steps[0].plan.expiresAt,aliases:Object.freeze([...actors.keys()])});
}
export async function matrixCommand(command:string,values:ReadonlyMap<string,string>,root:string,io:IO,signal:AbortSignal,now:()=>number,
  resolveSecret:TestSecretResolver,allowed:()=>boolean=()=>true){
  const fail=(code:number,reason:string)=>{io.stderr('Contractivo: '+reason+'\n');return code;};
  const path=values.get('config');
  if(!workspaceRelative(path))return fail(2,'INVALID_MATRIX_PATH');
  const running=command==='matrix-run',raw=values.get('created-at')??'',approval=values.get('approve')??'';
  if(running&&(!values.has('allow-network')||!values.has('allow-identities')||!values.has('json')||
      !/^(?:0|[1-9]\d{0,15})$/u.test(raw)||!/^[a-f0-9]{64}$/u.test(approval)))return fail(4,'EXPLICIT_MATRIX_APPROVAL_REQUIRED');
  let plan:Awaited<ReturnType<typeof prepareAuthorizationMatrix>>;
  try{plan=await prepareAuthorizationMatrix(root,path,running?Number(raw):now());}catch{return fail(2,'INVALID_MATRIX');}
  if(signal.aborted)return fail(130,'CANCELLED');
  if(!allowed())return fail(4,'CONTEXT_CHANGED');
  if(!running){
    io.stdout(JSON.stringify({schemaVersion:1,kind:'matrix-plan-review',planSha256:plan.sha256,createdAt:plan.createdAt,expiresAt:plan.expiresAt,
      requestCount:plan.steps.length,cases:plan.steps.map((step,index)=>({index:index+1,kind:step.kind,expected:step.item.expect,planSha256:step.plan.sha256})),
      review:'Review exact config, principals and synthetic resource ownership; credentials are resolved only during approved run.'},null,2)+'\n');return 0;
  }
  const current=()=>allowed()&&now()>=plan.createdAt&&now()<plan.expiresAt;
  if(plan.sha256!==approval||!current())return fail(4,'STALE_OR_ALTERED_APPROVAL');
  // Resolve every required alias before any IO; equal tokens cannot establish distinct principals.
  const secrets=new Map<string,string>();
  try{
    for(const alias of plan.aliases){
      const secret=await resolveSecret(alias);
      if(!validTestToken(secret)||[...secrets.values()].includes(secret))return fail(4,'MISSING_OR_AMBIGUOUS_IDENTITY');
      secrets.set(alias,secret);
    }
  }catch{return fail(4,'IDENTITY_RESOLUTION_FAILED');}
  const startedAt=now(),deadline=AbortSignal.timeout(120000),combined=AbortSignal.any([signal,deadline]);
  const passedControls=new Set<number>();
  const rows:{index:number;kind:MatrixStep['kind'];outcome:string;reason:string;evidence?:RunEvidence}[]=[];
  let blocked=false;
  try{
    for(const [index,step] of plan.steps.entries()){
      let outcome='BLOCKED',reason='controlNotPassed',evidence:RunEvidence|undefined;
      if(signal.aborted){outcome='CANCELLED';reason='cancelled';}
      else if(blocked||!current()){blocked=true;reason='staleApproval';}
      else if(deadline.aborted){reason='runTimeout';}
      else{
        const ownerControl=plan.steps.findIndex((candidate,i)=>i<index&&candidate.item.expect==='allow'&&candidate.item.identity===step.item.owner&&candidate.plan.request.url===step.plan.request.url&&candidate.plan.request.method===step.plan.request.method);
        const ownControl=plan.steps.findIndex((candidate,i)=>i<index&&candidate.item.expect==='allow'&&candidate.item.identity===step.item.identity);
        if(step.item.expect==='allow'||(passedControls.has(ownerControl)&&(step.item.identity==='anonymous'||passedControls.has(ownControl)))){
          let fresh:Awaited<ReturnType<typeof prepareAuthorizationMatrix>>|undefined;
          try{fresh=await prepareAuthorizationMatrix(root,path,plan.createdAt);}catch{/* fail closed */}
          if(signal.aborted){outcome='CANCELLED';reason='cancelled';}
          else if(!fresh||fresh.sha256!==approval||!current()){blocked=true;reason='staleApproval';}
          else if(deadline.aborted){reason='runTimeout';}
          else{
            const started=now();
            const result=await executeDeclaredAssertions(fresh.steps[index].prepared.inventory,step.plan,combined,undefined,alias=>secrets.get(alias));
            evidence=recordRun(step.plan,result,started,Math.max(started,now()),randomBytes(32)).report;
            const gate=strictEvidenceGate(evidence);
            if(gate.exitCode===4)blocked=true;
            outcome=signal.aborted?'CANCELLED':gate.exitCode===0?'PASS':gate.exitCode===1?'FAIL':gate.exitCode===4?'BLOCKED':'INCONCLUSIVE';
            reason=signal.aborted?'cancelled':gate.reason;
            if(outcome==='PASS'&&step.item.expect==='allow')passedControls.add(index);
          }
        }
      }
      rows.push({index:index+1,kind:step.kind,outcome,reason,...(evidence?{evidence}:{})});
    }
  }finally{secrets.clear();}
  const exitCode=signal.aborted?130:blocked?4:rows.some(row=>row.outcome==='FAIL')?1:rows.every(row=>row.outcome==='PASS')?0:3;
  const body={schemaVersion:1,kind:'authorization-matrix',runId:randomBytes(16).toString('hex'),planSha256:plan.sha256,startedAt,finishedAt:Math.max(startedAt,now()),cases:rows,exitCode,
    limitations:['operator-attested synthetic identities and ownership','read-only loopback bearer test','not proof of global access policy']};
  io.stdout(JSON.stringify({...body,digest:hash(JSON.stringify(body))},null,2)+'\n');return exitCode;
}
