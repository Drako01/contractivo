import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { parseBoundedControlJson } from './bounded-json.ts';
import { validateEvidence } from './evidence-validation.ts';
import { validateScenarioEvidence } from './scenario-evidence.ts';
import { readWorkspaceText } from './workspace-text.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import type { ScenarioEvidence } from './scenario-evidence.ts';
import type { EvidenceFormat } from './run-evidence.ts';
export const ADVANCED_LIMIT=262144;
const fixtureLimits=['static synthetic resource; matching create and cleanup attested by operator','cleanup attempted once only after create attempt and valid context','absence observation does not prove internal rollback','DELETE 204 does not verify wire body; cleanup outcome requires separate absence observation'];
const specifications={
  'fixture-lifecycle':{phases:['precondition','create','verify','cleanup','absence'],limitations:fixtureLimits},
  'idempotency-lifecycle':{phases:['precondition','effectBefore','create','verify','effectFirst','replay','effectAfter','cleanup','absence','effectCleanup'],limitations:[...fixtureLimits,'exactly one explicitly approved replay; count observed before, after first, after replay and after cleanup; operator attests effect scope']},
  'transition-lifecycle':{phases:['precondition','create','verify','update','verifyUpdated','reject','verifyUnchanged','cleanup','absence'],limitations:[...fixtureLimits,'explicit initial and updated states; rejected transition followed by identical independent read; no internal-state claim']},
  'authorization-matrix':{phases:[],limitations:['operator-attested synthetic identities and ownership','read-only loopback bearer test','not proof of global access policy']},
  'pagination-verification':{phases:[],limitations:['explicit stable synthetic dataset; exact ordered IDs and reviewed cursors','no arbitrary cursor following or raw response retention']}
} as const;
export type AdvancedKind=keyof typeof specifications;
type Row=Readonly<{phase?:string;index?:number;kind?:string;outcome:string;reason:string;evidence?:RunEvidence}>;
export type AdvancedEvidence=Readonly<{schemaVersion:1|2;kind:AdvancedKind;runId:string;planSha256:string;startedAt:number;finishedAt:number;
  steps?:readonly Row[];pages?:readonly Row[];cases?:readonly Row[];omitted?:readonly number[];residue?:string;expectedCount?:number;exitCode:0|1|3|4|130;limitations:readonly string[];digest:string}>;
export type AnyEvidence=RunEvidence|ScenarioEvidence|AdvancedEvidence;
function invalid():never{throw new Error('INVALID_ADVANCED_EVIDENCE');}
function object(raw:unknown):Record<string,unknown>{if(!raw||typeof raw!=='object'||Array.isArray(raw)||![Object.prototype,null].includes(Object.getPrototypeOf(raw)))return invalid();return raw as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,keys:string[]){if(Object.keys(raw).length!==keys.length||keys.some(key=>!Object.hasOwn(raw,key)))invalid();}
function integer(value:unknown,min:number,max:number):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)return invalid();return value;}
function hex(value:unknown,len:number):string{if(typeof value!=='string'||value.length!==len||!/^[a-f0-9]+$/u.test(value))return invalid();return value;}
export const isAdvancedKind=(value:unknown):value is AdvancedKind=>typeof value==='string'&&Object.hasOwn(specifications,value);
function cleanupEligible(e:RunEvidence){
  return e.method==='DELETE'&&e.executionStatus==='completed'&&e.observation.outcome==='observed'&&e.observation.status===204&&e.observation.bytes===0&&
    e.results.some(r=>r.id==='manual-status'&&r.verdict==='PASS')&&e.results.some(r=>r.id==='declared-status'&&r.verdict==='PASS')&&
    e.results.some(r=>r.id==='declared-body'&&r.verdict==='SKIP'&&r.reason==='protocolExcluded')&&
    e.results.every(r=>r.verdict==='PASS'||r.verdict==='SKIP'&&(r.reason==='noExpectation'||r.id==='declared-body'&&r.reason==='protocolExcluded'));
}
export function advancedRows(report:AdvancedEvidence):readonly Row[]{return report.steps??report.pages??report.cases??[];}
export function validateAdvancedEvidence(raw:unknown):AdvancedEvidence{
  const item=object(raw),kind=item.kind;
  if(!isAdvancedKind(kind)||item.schemaVersion!==1&&!(item.schemaVersion===2&&kind==='authorization-matrix'))return invalid();
  const selective=item.schemaVersion===2;
  const spec=specifications[kind],fixture=spec.phases.length>0,page=kind==='pagination-verification',key=fixture?'steps':page?'pages':'cases';
  exact(item,['schemaVersion','kind','runId','planSha256','startedAt','finishedAt',key,...(fixture?['residue']:page?['expectedCount']:selective?['omitted']:[]),'exitCode','limitations','digest']);
  const limitations=selective?[...spec.limitations,'explicit filtered scope; omitted cases are not verified']:spec.limitations;
  if(JSON.stringify(item.limitations)!==JSON.stringify(limitations))return invalid();
  const startedAt=integer(item.startedAt,0,8640000000000000),finishedAt=integer(item.finishedAt,startedAt,8640000000000000);
  const list=item[key];
  if(!Array.isArray(list)|| (fixture?list.length!==spec.phases.length:list.length<(page||selective?2:3)||list.length>8))return invalid();
  let omitted:readonly number[]|undefined;
  let indices=list.map((_row,i)=>i+1);
  if(selective){
    if(!Array.isArray(item.omitted)||list.length+item.omitted.length<3||list.length+item.omitted.length>8)return invalid();
    const total=list.length+item.omitted.length;
    const values=item.omitted.map(value=>integer(value,1,total));
    if(values.some((value,i)=>i>0&&value<=values[i-1]))return invalid();
    omitted=Object.freeze(values);
    indices=Array.from({length:total},(_value,i)=>i+1).filter(index=>!values.includes(index));
  }
  const rows:readonly Row[]=Object.freeze(list.map((raw,i):Row=>{
    const row=object(raw),has=Object.hasOwn(row,'evidence'),outcome=row.outcome,reason=row.reason;
    exact(row,[...(fixture?['phase']:page?['index']:['index','kind']),'outcome','reason',...(has?['evidence']:[])]);
    if(typeof outcome!=='string'||!['PASS','FAIL','INCONCLUSIVE','BLOCKED','CANCELLED'].includes(outcome)||typeof reason!=='string')return invalid();
    if(fixture?row.phase!==spec.phases[i]:row.index!==indices[i])return invalid();
    if(!fixture&&!page&&(typeof row.kind!=='string'||!['owner','rbac','crossTenant','anonymous','crossOwner'].includes(row.kind)))return invalid();
    const label=fixture?{phase:row.phase as string}:page?{index:indices[i]}:{index:indices[i],kind:row.kind as string};
    if(!has){
      const reasons:Record<string,string>={cancelled:'CANCELLED',staleApproval:'BLOCKED',runTimeout:'BLOCKED',operationalError:'INCONCLUSIVE',
        ...(fixture?{preconditionNotPassed:'BLOCKED'}:page?{previousPageNotPassed:'BLOCKED'}:{controlNotPassed:'BLOCKED'})};
      if(!Object.hasOwn(reasons,reason)||reasons[reason]!==outcome)return invalid();
      return Object.freeze({...label,outcome,reason});
    }
    const evidence=validateEvidence(row.evidence);
    if(evidence.startedAt<startedAt||evidence.finishedAt>finishedAt)return invalid();
    if(fixture){
      const methods=row.phase==='create'||row.phase==='replay'?['POST']:row.phase==='cleanup'?['DELETE']:row.phase==='update'||row.phase==='reject'?['PUT','PATCH']:['GET'];
      if(!methods.includes(evidence.method))return invalid();
    }else if(!(page?['GET']:['GET','HEAD']).includes(evidence.method))return invalid();
    const gate=strictEvidenceGate(evidence),expected=gate.exitCode===0?'PASS':gate.exitCode===1?'FAIL':gate.exitCode===4?'BLOCKED':'INCONCLUSIVE';
    const valid=reason===gate.reason&&outcome===expected&&!(page&&gate.exitCode===0)||
      reason==='cancelled'&&outcome==='CANCELLED'||reason==='runTimeout'&&outcome==='INCONCLUSIVE'||
      page&&gate.exitCode===0&&evidence.observation.outcome==='observed'&&evidence.observation.status===200&&
      ((reason==='pageMatched'&&outcome==='PASS')||(reason==='pageMismatch'&&outcome==='FAIL')||(reason==='pageNotObserved'&&outcome==='INCONCLUSIVE'))||
      fixture&&row.phase==='cleanup'&&cleanupEligible(evidence)&&
      ((reason==='cleanupAwaitingAbsence'&&outcome==='INCONCLUSIVE')||(reason==='cleanupStatusAndAbsenceObserved'&&outcome==='PASS'));
    if(!valid)return invalid();
    if(fixture&&outcome==='PASS'&&evidence.observation.outcome==='observed'){
      const statuses=row.phase==='precondition'||row.phase==='absence'?[404]:row.phase==='create'||row.phase==='replay'?[200,201]:row.phase==='cleanup'?[200,204,404]:row.phase==='reject'?[400,409,422]:[200];
      if(!statuses.includes(evidence.observation.status))return invalid();
    }
    return Object.freeze({...label,outcome,reason,evidence});
  }));
  if(selective&&(!rows.some(row=>row.kind!=='owner')||rows.some((row,i)=>row.kind!=='owner'&&row.evidence&&rows.slice(0,i).filter(previous=>previous.kind==='owner'&&previous.outcome==='PASS').length<(row.kind==='anonymous'?1:2))))return invalid();
  const nested=rows.flatMap(row=>row.evidence?[row.evidence]:[]);
  if(new Set(nested.map(r=>r.runId)).size!==nested.length||nested.some((r,i)=>i>0&&r.startedAt<nested[i-1].finishedAt))return invalid();
  let residue:string|undefined,expectedCount:number|undefined;
  if(fixture){
    const passed=(phase:string)=>rows.some(row=>row.phase===phase&&row.outcome==='PASS');
    if(rows.some(r=>r.reason==='cleanupStatusAndAbsenceObserved')&&!passed('absence'))return invalid();
    // Create may have been attempted even if evidence could not be recorded.
    const create=rows.find(row=>row.phase==='create')!;
    const attempted=!!create.evidence||create.reason==='operationalError';
    residue=attempted?(passed('absence')&&(kind!=='idempotency-lifecycle'||passed('effectCleanup'))?'absence-observed':'unknown'):'not-created-by-run';
    if(item.residue!==residue)return invalid();
    if(rows.some(row=>row.phase==='replay'&&row.evidence)&&(!passed('create')||!passed('verify')||!passed('effectFirst')))return invalid();
    if(rows.some(row=>row.phase==='reject'&&row.evidence)&&!passed('verifyUpdated'))return invalid();
  }else if(page){
    expectedCount=integer(item.expectedCount,1,256);
    if(rows.some((row,i)=>i>0&&row.evidence&&rows.slice(0,i).some(prev=>prev.outcome!=='PASS')))return invalid();
  }
  const blocked=rows.some(row=>row.reason==='staleApproval'||row.evidence?.executionStatus==='blocked');
  const expected=rows.some(r=>r.outcome==='CANCELLED')?130:blocked?4:rows.some(r=>r.outcome==='FAIL')?1:
    rows.every(r=>r.outcome==='PASS')&&(!fixture||residue==='absence-observed')?0:3;
  if(item.exitCode!==expected&&item.exitCode!==130)return invalid();
  const body={schemaVersion:(selective?2:1) as 1|2,kind,runId:hex(item.runId,32),planSha256:hex(item.planSha256,64),startedAt,finishedAt,
    ...(fixture?{steps:rows,residue}:page?{pages:rows,expectedCount}:{cases:rows,...(selective?{omitted}: {})}),exitCode:item.exitCode as AdvancedEvidence['exitCode'],limitations};
  const digest=hex(item.digest,64);
  if(createHash('sha256').update(JSON.stringify(body),'utf8').digest('hex')!==digest)return invalid();
  return Object.freeze({...body,digest});
}
export function validateAnyEvidence(raw:unknown):AnyEvidence{
  const item=object(raw);
  if(isAdvancedKind(item.kind))return validateAdvancedEvidence(item);
  return item.kind==='scenario-run'?validateScenarioEvidence(item):validateEvidence(item);
}
export async function importAnyEvidence(root:string,path:string):Promise<AnyEvidence>{
  if(extname(path)!=='.json')return invalid();
  return validateAnyEvidence(parseBoundedControlJson((await readWorkspaceText(root,path,ADVANCED_LIMIT)).text,ADVANCED_LIMIT));
}
export function renderAdvancedEvidence(input:AdvancedEvidence,format:EvidenceFormat):string{
  const report=validateAdvancedEvidence(input),rows=advancedRows(report);
  if(format==='json')return JSON.stringify(report,null,2)+'\n';
  const names=rows.map((r,i)=>r.phase??'step-'+(r.index??i+1));
  if(format==='markdown')return ['# Contractivo — '+report.kind,'','Digest: '+report.digest,'Exit: '+report.exitCode,
    ...(report.residue?['Residue: '+report.residue]:[]),...(report.omitted?['Omitted cases: '+(report.omitted.join(', ')||'none')]:[]),'','| Step | Outcome | Reason |','| --- | --- | --- |',...rows.map((r,i)=>'| '+names[i]+' | '+r.outcome+' | '+r.reason+' |'),'','Limitations: '+report.limitations.join('; '),''].join('\n');
  if(format!=='junit')return invalid();
  const failures=rows.filter(r=>r.outcome==='FAIL').length,errors=rows.filter(r=>!['PASS','FAIL'].includes(r.outcome)).length;
  const terminal=report.exitCode!==0&&failures===0&&errors===0?1:0;
  const cases=rows.map((r,i)=>'<testcase classname="contractivo.advanced" name="'+names[i]+'">'+(r.outcome==='PASS'?'':r.outcome==='FAIL'?'<failure message="'+r.reason+'"/>':'<error message="'+r.reason+'"/>')+'</testcase>');
  for(const index of report.omitted??[])cases.push('<testcase classname="contractivo.advanced" name="step-'+index+'"><skipped message="not selected"/></testcase>');
  if(terminal)cases.push('<testcase classname="contractivo.advanced" name="termination"><error message="nonzero exit"/></testcase>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="contractivo-advanced" tests="'+cases.length+'" failures="'+failures+'" errors="'+(errors+terminal)+'" skipped="'+(report.omitted?.length??0)+'">\n'+cases.join('\n')+'\n</testsuite>\n';
}
/** Exact envelope schema accepted by Vinculivo's normalizeEvidenceReport. No Git SHA inferred from digest. */
export function vinculivoEnvelope(input:AnyEvidence){
  const report=validateAnyEvidence(input);
  const exit=report.kind==='single-request'?strictEvidenceGate(report).exitCode:report.exitCode;
  const outcomes=report.kind==='single-request'?report.results.map(r=>r.verdict):report.kind==='scenario-run'?report.steps.map(r=>r.outcome):[...advancedRows(report).map(r=>r.outcome),...(report.omitted??[]).map(()=> 'SKIP')];
  const counts=['PASS','FAIL','INCONCLUSIVE','BLOCKED','CANCELLED','SKIP','UNSUPPORTED'].map(v=>v+'='+outcomes.filter(o=>o===v).length).join(', ');
  return Object.freeze({schema:'vinculivo-evidence-v1',provider:'Contractivo',title:'Contractivo '+report.kind,
    summary:'Operator-provided report; not independently authenticated. Strict exit '+exit+'. '+counts+'. Report digest '+report.digest+'. Plan SHA-256 '+report.planSha256+'. Synthetic reviewed scope only; not a certification.'});
}
