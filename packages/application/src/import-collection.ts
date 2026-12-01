import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { postmanCandidates,brunoCandidates } from '../../adapters/src/collection-import.ts';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';
import { availableRequestPreviews } from '../../adapters/src/request-preview.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { parseCliConfig,workspaceRelative } from './local-request-config.ts';
export async function importCollection(root:string,input:string,format:string,contract:string,baseUrl:string){
  if(!workspaceRelative(input)||!workspaceRelative(contract)||!['postman','bruno'].includes(format))throw new Error('INVALID_IMPORT');
  const source=await readWorkspaceText(root,resolve(root,input),262144);
  const imported=format==='postman'?postmanCandidates(source.text):brunoCandidates(source.text);
  const environment=localEnvironment(baseUrl),inventory=await importWorkspaceContract(root,resolve(root,contract));
  if(inventory.diagnostics.length)throw new Error('INCOMPLETE_CONTRACT');
  const previews=availableRequestPreviews(inventory,environment);
  const candidates=imported.operations.flatMap(op=>{
    const operation=inventory.operations.find(candidate=>candidate.method===op.method&&candidate.path===op.path);
    if(!operation||!previews.some(preview=>preview.operationId===operation.id))return [];
    const responses=inventory.content[operation.id]?.responses??[];
    const success=responses.filter(response=>/^2[0-9]{2}$/u.test(response.status));
    if(success.length!==1||responses.some(response=>response.status==='2XX'))return [];
    return [parseCliConfig(JSON.stringify({schemaVersion:1,contract,baseUrl:environment.baseUrl,method:op.method,path:op.path,statusExpectation:success[0].status}))];
  });
  return Object.freeze({schemaVersion:1,kind:'collection-candidates',format,sourceSha256:createHash('sha256').update(source.text,'utf8').digest('hex'),contractSha256:inventory.source.sha256,
    excluded:imported.excluded+imported.operations.length-Math.min(8,candidates.length),losses:Object.freeze([...new Set([...imported.losses,'assertionsNotImported','originReplaced','humanReviewRequired'])]),
    cases:Object.freeze(candidates.slice(0,8).map((config,index)=>Object.freeze({id:'import-'+(index+1),config})))});
}
