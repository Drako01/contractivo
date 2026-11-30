import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';
import { availableRequestPreviews } from '../../adapters/src/request-preview.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { parseCliConfig, workspaceRelative } from './local-request-config.ts';
import type { CliConfig } from './local-request-config.ts';
const MAX_CASES=8;
export type GeneratedCase=Readonly<{ id:string; config:CliConfig }>;
/** Offline deterministic candidates, not authorization. Only unambiguous declared success statuses and literal GET/HEAD. */
export async function generateCases(root:string,contract:string,baseUrl:string,seed:number,limit:number):Promise<Readonly<{
  schemaVersion:1;kind:'case-candidates';contractSha256:string;seed:number;eligible:number;excluded:number;cases:readonly GeneratedCase[];limitations:readonly string[];
}>>{
  if(!workspaceRelative(contract)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||
     !Number.isSafeInteger(limit)||limit<1||limit>MAX_CASES)throw new Error('INVALID_GENERATION');
  const environment=localEnvironment(baseUrl);
  const inventory=await importWorkspaceContract(root,resolve(root,contract));
  if(inventory.diagnostics.length)throw new Error('INCOMPLETE_CONTRACT');
  const operations=new Map(inventory.operations.map(op=>[op.id,op]));
  const candidates=availableRequestPreviews(inventory,environment).flatMap(preview=>{
    const operation=operations.get(preview.operationId);
    if(!operation||!['GET','HEAD'].includes(preview.method))return [];
    const success=inventory.content[operation.id]?.responses.map(row=>row.status).filter(status=>/^2[0-9]{2}$/u.test(status))??[];
    // Do not choose between multiple success alternatives or a broad 2XX declaration.
    if(success.length!==1||inventory.content[operation.id]?.responses.some(row=>row.status==='2XX'))return [];
    const config=parseCliConfig(JSON.stringify({schemaVersion:1,contract,baseUrl:environment.baseUrl,method:preview.method,
      path:operation.path,statusExpectation:success[0]}));
    const rank=createHash('sha256').update(JSON.stringify([seed,operation.method,operation.path])).digest('hex');
    return [{rank,config}];
  }).sort((a,b)=>a.rank<b.rank?-1:a.rank>b.rank?1:0);
  const cases=Object.freeze(candidates.slice(0,limit).map(({config},index)=>Object.freeze({id:'case-'+(index+1),config})));
  return Object.freeze({schemaVersion:1,kind:'case-candidates',contractSha256:inventory.source.sha256,seed,eligible:candidates.length,
    excluded:inventory.operations.length-candidates.length,cases,limitations:Object.freeze(['candidate-only; human review required','literal read-only local requests only','no negative cases, inferred business rules or traffic'])});
}
