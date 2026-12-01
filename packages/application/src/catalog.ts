import { resolve, join } from 'node:path';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { sha256Text,writeCatalog } from '../../adapters/src/workspace-atomic.ts';
import { importEvidenceFile,validateEvidence } from '../../adapters/src/evidence-validation.ts';
import { importScenarioEvidence,validateScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import type { ScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import { parseScenario } from '../../core/src/scenario.ts';
import type { Scenario } from '../../core/src/scenario.ts';
import { HISTORY_RETENTION_MS } from '../../core/src/run-evidence.ts';
import { workspaceRelative } from './local-request-config.ts';

const MAX_SCENARIOS=32,MAX_REPORTS=32;
export type CatalogScenario=Readonly<{id:string;definition:Scenario}>;
type Report=RunEvidence|ScenarioEvidence;
export type Catalog=Readonly<{schemaVersion:1;revision:number;scenarios:readonly CatalogScenario[];reports:readonly Report[];baselineId:string|null}>;
type IO=Readonly<{stdout:(value:string)=>void;stderr:(value:string)=>void}>;
const token=(value:unknown):value is string=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,31}$/u.test(value);
function invalid():never{throw new Error('INVALID_CATALOG');}
function obj(raw:unknown):Record<string,unknown>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid();
  return raw as Record<string,unknown>;
}
function exact(raw:Record<string,unknown>,keys:readonly string[]){
  if(Object.keys(raw).length!==keys.length||keys.some(key=>!Object.hasOwn(raw,key)))invalid();
}
function validateReport(raw:unknown):Report{
  const item=obj(raw);
  return item.kind==='scenario-run'?validateScenarioEvidence(item):validateEvidence(item);
}
export function parseCatalog(raw:unknown):Catalog{
  const item=obj(raw);exact(item,['schemaVersion','revision','scenarios','reports','baselineId']);
  if(item.schemaVersion!==1||typeof item.revision!=='number'||!Number.isSafeInteger(item.revision)||item.revision<0||
    !Array.isArray(item.scenarios)||item.scenarios.length>MAX_SCENARIOS||!Array.isArray(item.reports)||item.reports.length>MAX_REPORTS)return invalid();
  const scenarios=Object.freeze(item.scenarios.map((value:unknown):CatalogScenario=>{
    const row=obj(value);exact(row,['id','definition']);if(!token(row.id))return invalid();
    return Object.freeze({id:row.id,definition:parseScenario(row.definition,workspaceRelative)});
  }));
  const reports=Object.freeze(item.reports.map(validateReport));
  if(new Set(scenarios.map(row=>row.id)).size!==scenarios.length||new Set(reports.map(row=>row.runId)).size!==reports.length||
     (item.baselineId!==null&&(typeof item.baselineId!=='string'||!reports.some(row=>row.runId===item.baselineId))))return invalid();
  return Object.freeze({schemaVersion:1,revision:item.revision,scenarios,reports,baselineId:item.baselineId as string|null});
}
const empty=()=>parseCatalog({schemaVersion:1,revision:0,scenarios:[],reports:[],baselineId:null});
const encode=(catalog:Catalog)=>JSON.stringify(parseCatalog(catalog),null,2)+'\n';
export function catalogFilename(name:string):string{
  if(!token(name))return invalid();return 'contractivo-catalog-'+name+'.json';
}
export async function readCatalog(root:string,name:string){
  const source=await readWorkspaceText(root,join(root,catalogFilename(name)),1048576);
  return {catalog:parseCatalog(parseBoundedControlJson(source.text,1048576)),sha256:sha256Text(source.text)};
}
export function pruneCatalog(catalog:Catalog,now:number):Catalog{
  if(!Number.isSafeInteger(now)||now<0)return invalid();
  const reports=catalog.reports.filter(row=>row.finishedAt<=now&&now-row.finishedAt<=HISTORY_RETENTION_MS);
  return parseCatalog({...catalog,reports,baselineId:reports.some(row=>row.runId===catalog.baselineId)?catalog.baselineId:null});
}
export async function catalogCommand(command:string,values:ReadonlyMap<string,string>,root:string,io:IO,signal:AbortSignal,now:()=>number,allowed:()=>boolean=()=>true){
  const fail=(code:number,reason:string)=>{io.stderr('Contractivo: '+reason+'\n');return code;};
  const name=values.get('catalog');
  if(!name||!token(name))return fail(2,'INVALID_CATALOG_NAME');
  if(!allowed())return fail(4,'CONTEXT_CHANGED');
  try{
    if(command==='catalog-init'){
      if(!values.has('write'))return fail(4,'EXPLICIT_WRITE_REQUIRED');
      const catalog=empty(),sha256=await writeCatalog(root,catalogFilename(name),encode(catalog),undefined,()=>!signal.aborted&&allowed());
      io.stdout(JSON.stringify({schemaVersion:1,revision:0,sha256})+'\n');return 0;
    }
    const read=await readCatalog(root,name),catalog=pruneCatalog(read.catalog,now());
    if(signal.aborted)return fail(130,'CANCELLED');
    if(!allowed())return fail(4,'CONTEXT_CHANGED');
    if(command==='catalog-list'){
      const query=values.get('query'),tag=values.get('tag');
      if(query!==undefined&&!token(query)||tag!==undefined&&!token(tag))return fail(2,'INVALID_FILTER');
      const scenarios=catalog.scenarios.filter(row=>(!query||row.id.includes(query))&&(!tag||row.definition.steps.some(step=>step.tags.includes(tag))))
        .map(row=>({id:row.id,steps:row.definition.steps.length,tags:[...new Set(row.definition.steps.flatMap(step=>step.tags))].sort()}));
      io.stdout(JSON.stringify({schemaVersion:1,revision:catalog.revision,sha256:read.sha256,scenarios,
        reports:catalog.reports.map(row=>({runId:row.runId,kind:row.kind,digest:row.digest,finishedAt:row.finishedAt,provenance:'persisted-unverified'})),baselineId:catalog.baselineId},null,2)+'\n');return 0;
    }
    if(command==='catalog-get'){
      const id=values.get('id'),row=catalog.scenarios.find(row=>row.id===id);
      if(!row)return fail(2,'SCENARIO_NOT_FOUND');
      io.stdout(JSON.stringify(row.definition,null,2)+'\n');return 0;
    }
    if(!values.has('write')||values.get('expect')!==read.sha256)return fail(4,'EXACT_CATALOG_WRITE_REQUIRED');
    let scenarios=[...catalog.scenarios],reports=[...catalog.reports],baselineId=catalog.baselineId;
    const id=values.get('id'),input=values.get('input');
    if(command==='catalog-add'||command==='catalog-edit'){
      if(!token(id)||!workspaceRelative(input)||!input.endsWith('.json'))return fail(2,'INVALID_SCENARIO_INPUT');
      const source=await readWorkspaceText(root,resolve(root,input),32768);
      const definition=parseScenario(parseBoundedControlJson(source.text,32768),workspaceRelative);
      const index=scenarios.findIndex(row=>row.id===id);
      if(command==='catalog-add'?index>=0:index<0)return fail(2,'SCENARIO_ID_CONFLICT');
      const row=Object.freeze({id,definition});
      if(index<0)scenarios.push(row);else scenarios[index]=row;
    }else if(command==='catalog-duplicate'){
      const row=scenarios.find(row=>row.id===id),target=values.get('new-id');
      if(!row||!token(target)||scenarios.some(row=>row.id===target))return fail(2,'SCENARIO_ID_CONFLICT');
      scenarios.push(Object.freeze({id:target,definition:row.definition}));
    }else if(command==='catalog-delete'){
      if(!scenarios.some(row=>row.id===id))return fail(2,'SCENARIO_NOT_FOUND');
      scenarios=scenarios.filter(row=>row.id!==id);
    }else if(command==='catalog-add-report'){
      if(!workspaceRelative(input)||!input.endsWith('.json'))return fail(2,'INVALID_REPORT_INPUT');
      const source=await readWorkspaceText(root,resolve(root,input),131072);
      const report=validateReport(parseBoundedControlJson(source.text,131072));
      if(report.finishedAt>now()||now()-report.finishedAt>HISTORY_RETENTION_MS)return fail(2,'REPORT_OUTSIDE_RETENTION');
      const old=reports.find(row=>row.runId===report.runId);
      if(old&&old.digest!==report.digest)return fail(2,'REPORT_ID_CONFLICT');
      if(!old)reports.push(report);
      reports.sort((a,b)=>b.finishedAt-a.finishedAt);
      reports=reports.slice(0,MAX_REPORTS);
      if(!reports.some(row=>row.runId===baselineId))baselineId=null;
    }else if(command==='catalog-baseline'){
      if(!reports.some(row=>row.runId===id))return fail(2,'REPORT_NOT_FOUND');
      baselineId=id!;
    }else if(command==='catalog-prune'){
      // Prune was performed above; persisted only after the exact write lease.
    }else return fail(2,'INVALID_CATALOG_COMMAND');
    const next=parseCatalog({schemaVersion:1,revision:catalog.revision+1,scenarios,reports,baselineId});
    const sha256=await writeCatalog(root,catalogFilename(name),encode(next),read.sha256,()=>!signal.aborted&&allowed());
    io.stdout(JSON.stringify({schemaVersion:1,revision:next.revision,sha256})+'\n');return 0;
  }catch{return signal.aborted?fail(130,'CANCELLED'):fail(2,'INVALID_OR_STALE_CATALOG');}
}
