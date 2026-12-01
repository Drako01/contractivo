import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { postmanCandidates,brunoCandidates } from '../packages/adapters/src/collection-import.ts';
import { runCli } from '../packages/cli/src/commands.ts';
const schema='https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
test('collection adapters never return scripts, supplied origins, auth, headers or raw examples',()=>{
  const r=postmanCandidates(JSON.stringify({info:{schema},event:[{script:{exec:['SECRET_CANARY']}}],item:[{request:{method:'GET',url:'{{baseUrl}}/items'}},{request:{method:'GET',url:'https://evil.example/items'}},{request:{method:'GET',url:'/items',auth:{type:'bearer'}}}]}));
  assert.deepEqual(r.operations,[{method:'GET',path:'/items'}]);assert.equal(r.excluded,2);assert.ok(r.losses.includes('scriptsOmitted'));assert.ok(!JSON.stringify(r).includes('SECRET_CANARY'));
  const bru='meta {\n name: demo\n type: http\n seq: 1\n}\nget {\n url: {{baseUrl}}/items\n body: none\n auth: none\n}\n';
  assert.deepEqual(brunoCandidates(bru).operations,[{method:'GET',path:'/items'}]);
  assert.equal(brunoCandidates(bru+'script:pre-request {\n evil()\n}\n').operations.length,0);
});
async function invoke(root,args){let stdout='',stderr='';const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s});return {code,stdout,stderr};}
test('consumer requirements and imported candidates are bounded by the provider contract',async t=>{
  const root=await mkdtemp(join(tmpdir(),'contractivo-import-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const api={openapi:'3.1.0',paths:{'/items':{get:{responses:{200:{description:'ok',content:{'application/json':{schema:{type:'object'}}}}}}}}};
  await writeFile(join(root,'api.json'),JSON.stringify(api));
  await writeFile(join(root,'postman.json'),JSON.stringify({info:{schema},item:[{request:{method:'GET',url:'/items'}},{request:{method:'GET',url:'/unknown'}}]}));
  const r=await invoke(root,['collection-import','--input','postman.json','--format','postman','--contract','api.json','--base-url','http://127.0.0.1:8080']);
  assert.equal(r.code,0,r.stderr);assert.equal(JSON.parse(r.stdout).cases.length,1);assert.equal(JSON.parse(r.stdout).excluded,1);
  const requirement={method:'GET',path:'/items',status:'200',media:'application/json',headers:[]};
  await writeFile(join(root,'consumer.json'),JSON.stringify({schemaVersion:1,requirements:[requirement]}));
  const check=['consumer-check','--input','consumer.json','--contract','api.json'];
  assert.equal((await invoke(root,check)).code,0);
  await writeFile(join(root,'consumer.json'),JSON.stringify({schemaVersion:1,requirements:[{...requirement,status:'201'}]}));
  assert.equal((await invoke(root,check)).code,1);
});
