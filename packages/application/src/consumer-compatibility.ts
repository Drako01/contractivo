import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';
import { safeBindingName,isLiteralRequestPath } from '../../core/src/request-bindings.ts';
import { workspaceRelative } from './local-request-config.ts';
const digest=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
function obj(raw:unknown):Record<string,unknown>{if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('INVALID_CONSUMER');return raw as Record<string,unknown>;}
/** Explicit consumer wire requirements, not arbitrary schema-subtyping claims. */
export async function consumerCompatibility(root:string,input:string,provider:string){
  if(!workspaceRelative(input)||!workspaceRelative(provider))throw new Error('INVALID_CONSUMER');
  const source=await readWorkspaceText(root,resolve(root,input),32768),raw=obj(parseBoundedControlJson(source.text,32768));
  if(Object.keys(raw).length!==2||raw.schemaVersion!==1||!Array.isArray(raw.requirements)||raw.requirements.length<1||raw.requirements.length>32)throw new Error('INVALID_CONSUMER');
  const inventory=await importWorkspaceContract(root,resolve(root,provider));
  const rows=raw.requirements.map((entry,index)=>{
    const v=obj(entry);
    if(Object.keys(v).length!==5||!['GET','HEAD'].includes(String(v.method))||typeof v.path!=='string'||!isLiteralRequestPath(v.path)||
      typeof v.status!=='string'||!/^2[0-9]{2}$/u.test(v.status)||typeof v.media!=='string'||!(/^(?:none|application\/(?:json|[a-z0-9!#$&^_.+-]+\+json))$/u.test(v.media))||
      !Array.isArray(v.headers)||v.headers.length>8||!v.headers.every(h=>safeBindingName(h)&&h===h.toLowerCase())||new Set(v.headers).size!==v.headers.length)throw new Error('INVALID_CONSUMER');
    const op=inventory.operations.find(op=>op.method===v.method&&op.path===v.path);
    const result=(outcome:'PASS'|'FAIL'|'INCONCLUSIVE',reason:string)=>Object.freeze({index:index+1,outcome,reason});
    if(inventory.diagnostics.length)return result('INCONCLUSIVE','providerIncomplete');
    if(!op)return result('FAIL','operationMissing');
    if((inventory.parameters[op.id]??[]).some(p=>p.required))return result('FAIL','requiredInputAdded');
    if(inventory.security[op.id]?.alternatives.some(a=>a.length>0)||inventory.content[op.id]?.request.length)return result('INCONCLUSIVE','unsupportedProviderInputs');
    const response=inventory.content[op.id]?.responses.find(r=>r.status===v.status);
    if(!response)return result('FAIL','exactStatusMissing');
    if(v.media==='none'?response.mediaTypes.length!==0:!response.mediaTypes.includes(v.media))return result('FAIL','mediaMismatch');
    if(!v.headers.every(h=>response.requiredHeaders?.includes(h)))return result('FAIL','requiredHeaderMissing');
    return result('PASS','explicitWireRequirementsMatched');
  });
  const exitCode=rows.some(r=>r.outcome==='FAIL')?1:rows.every(r=>r.outcome==='PASS')?0:3;
  const body={schemaVersion:1,kind:'consumer-wire-compatibility',consumerSha256:digest(source.text),providerSha256:inventory.source.sha256,rows,exitCode,
    limitations:['explicit wire declarations only; no schema subtyping, no provider observation','use consumer-plan/run with explicit independent data assertions']};
  return Object.freeze({...body,digest:digest(JSON.stringify(body))});
}
