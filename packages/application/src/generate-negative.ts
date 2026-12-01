import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { validSyntheticJsonBody } from '../../core/src/request-json-body.ts';
import { assertRootSchema } from '../../core/src/schema-assertion.ts';
import { parseCliConfig,prepareCliConfig,workspaceRelative } from './local-request-config.ts';
/** Offline candidate generation: remove one explicitly required root field, validate failure.
 * Never sends invalid input, never infers authorization or error semantics. */
export async function generateNegative(root:string,path:string,seed:number,limit:number){
  if(!workspaceRelative(path)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Number.isInteger(limit)||limit<1||limit>8)throw new Error('INVALID_GENERATION');
  const source=await readWorkspaceText(root,resolve(root,path),32768),config=parseCliConfig(source.text,true),prepared=await prepareCliConfig(root,path,true);
  const rule=prepared.inventory.content[prepared.preview.operationId]?.syntheticJsonBody;
  const content=prepared.inventory.content[prepared.preview.operationId];
  if(!['PUT','PATCH'].includes(config.method)||!config.jsonBody||!rule||rule.kind!=='type'||!rule.required?.length||!content?.syntheticNegative)throw new Error('UNSUPPORTED_NEGATIVE_GENERATION');
  const statuses=content.responses.filter(r=>['400','422'].includes(r.status));
  if(statuses.length!==1||!statuses[0].mediaTypes.length)throw new Error('AMBIGUOUS_ERROR_EXPECTATION');
  const body=parseBoundedControlJson(config.jsonBody,4096);
  if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('INVALID_GENERATION');
  const cases=rule.required.flatMap(field=>{
    if(!Object.hasOwn(body,field))return [];
    const copy={...body} as Record<string,unknown>;delete copy[field];
    const jsonBody=JSON.stringify(copy);
    if(!validSyntheticJsonBody(jsonBody)||assertRootSchema(rule,jsonBody).verdict!=='FAIL')return [];
    const {pointerExpectations,headerExpectations,bodyExpectation,...rest}=config;
    const candidate=parseCliConfig(JSON.stringify({...rest,schemaVersion:3,negative:true,jsonBody,statusExpectation:statuses[0].status}),true,true);
    return [{rank:createHash('sha256').update(JSON.stringify([seed,field])).digest('hex'),config:candidate}];
  }).sort((a,b)=>a.rank<b.rank?-1:a.rank>b.rank?1:0).slice(0,limit).map(({config},i)=>({id:'negative-'+(i+1),config}));
  return {schemaVersion:1,kind:'negative-case-candidates',seed,contractSha256:prepared.inventory.source.sha256,cases,
    limitations:['candidate only; add explicit error-body assertion before using transition fixture','single required root field omission; no arbitrary injection or traffic']};
}
