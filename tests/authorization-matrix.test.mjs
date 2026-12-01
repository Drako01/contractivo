import { validateAdvancedEvidence,renderAdvancedEvidence,vinculivoEnvelope } from '../packages/adapters/src/advanced-evidence.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { matrixCommand } from '../packages/application/src/authorization-matrix.ts';
const tokens={alice:'test-private-alice-66',bob:'test-private-bob-66'};
async function setup(t,broken=false){
  const root=await mkdtemp(join(tmpdir(),'contractivo-matrix-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const hits=[];
  const server=createServer((req,res)=>{const token=req.headers.authorization;hits.push([req.url,token]);
    const own=req.url==='/items/a'?'Bearer '+tokens.alice:'Bearer '+tokens.bob;
    res.writeHead(token===own?200:token===undefined?401:broken?500:403);res.end();});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const contract={openapi:'3.1.0',components:{securitySchemes:{testBearer:{type:'http',scheme:'bearer'}}},paths:{'/items/{id}':{get:{
    'x-contractivo-auth-test':true,security:[{testBearer:[]}],parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}}],
    responses:Object.fromEntries([200,401,403,500].map(status=>[status,{description:'synthetic'}]))}}}};
  await writeFile(join(root,'api.json'),JSON.stringify(contract));
  const configs=[['a-own','a','200'],['b-own','b','200'],['b-cross','a','403'],['anon','a','401']];
  for(const [name,id,status] of configs)await writeFile(join(root,name+'.json'),JSON.stringify({schemaVersion:1,contract:'api.json',baseUrl,method:'GET',path:'/items/{id}',bindings:[{in:'path',name:'id',value:id}],statusExpectation:status}));
  const matrix={schemaVersion:1,scheme:'testBearer',identities:[{alias:'alice',role:'reader',tenant:'tenant-a'},{alias:'bob',role:'reader',tenant:'tenant-b'}],
    cases:[{id:'a-own',identity:'alice',owner:'alice',config:'a-own.json',expect:'allow'},{id:'b-own',identity:'bob',owner:'bob',config:'b-own.json',expect:'allow'},
      {id:'b-cross',identity:'bob',owner:'alice',config:'b-cross.json',expect:'deny'},{id:'anon',identity:'anonymous',owner:'alice',config:'anon.json',expect:'deny'}]};
  await writeFile(join(root,'matrix.json'),JSON.stringify(matrix));return {root,hits,matrix,contract};
}
async function invoke(root,command,extra=[],resolver=alias=>tokens[alias]){let stdout='',stderr='';const code=await matrixCommand(command,new Map([['config','matrix.json'],...extra]),root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s},new AbortController().signal,Date.now,resolver);return {code,stdout,stderr};}
const approval=p=>[['created-at',String(p.createdAt)],['approve',p.planSha256],['allow-network','true'],['allow-identities','true'],['json','true']];
test('authorization matrix verifies owner controls, cross-tenant and anonymous denial without retaining tokens',async t=>{
  const f=await setup(t),p=await invoke(f.root,'matrix-plan',[],()=>{throw Error('must not resolve on plan');});assert.equal(p.code,0,p.stderr);assert.deepEqual(f.hits,[]);
  const plan=JSON.parse(p.stdout);
  assert.equal((await invoke(f.root,'matrix-run',approval(plan).filter(x=>x[0]!=='allow-identities'))).code,4);
  assert.equal((await invoke(f.root,'matrix-run',approval(plan),()=>tokens.alice)).code,4);assert.deepEqual(f.hits,[]);
  const result=await invoke(f.root,'matrix-run',approval(plan));assert.equal(result.code,0,result.stderr);assert.equal(validateAdvancedEvidence(JSON.parse(result.stdout)).exitCode,0);assert.equal(f.hits.length,4);
  assert.deepEqual(JSON.parse(result.stdout).cases.map(row=>row.kind),['owner','owner','crossTenant','anonymous']);
  for(const secret of Object.values(tokens))assert.ok(!result.stdout.includes(secret));
  assert.ok(!result.stdout.includes('tenant-a'));assert.ok(!result.stdout.includes('/items'));
});
test('HTTP 500 never passes a denial; missing owner controls or missing contract opt-in reject offline',async t=>{
  const f=await setup(t,true),p=JSON.parse((await invoke(f.root,'matrix-plan')).stdout);
  const run=await invoke(f.root,'matrix-run',approval(p));assert.equal(run.code,1,run.stderr);assert.equal(JSON.parse(run.stdout).cases[2].outcome,'FAIL');
  const original=f.matrix;await writeFile(join(f.root,'matrix.json'),JSON.stringify({...original,cases:original.cases.slice(1)}));
  assert.equal((await invoke(f.root,'matrix-plan')).code,2);
  await writeFile(join(f.root,'matrix.json'),JSON.stringify(original));delete f.contract.paths['/items/{id}'].get['x-contractivo-auth-test'];
  await writeFile(join(f.root,'api.json'),JSON.stringify(f.contract));assert.equal((await invoke(f.root,'matrix-plan')).code,2);
});

test('filtered matrix binds actor selection, preserves necessary positive controls and records omitted indices',async t=>{
  const f=await setup(t);
  const filter=[['tenant','tenant-b']];
  const result=await invoke(f.root,'matrix-plan',filter,()=>{throw Error('offline plan');});
  assert.equal(result.code,0,result.stderr);
  const plan=JSON.parse(result.stdout);
  assert.equal(plan.schemaVersion,2);
  assert.deepEqual(plan.cases.map(row=>[row.index,row.kind]),[[1,'owner'],[2,'owner'],[3,'crossTenant']]);
  assert.deepEqual(plan.omitted,[4]);
  assert.equal((await invoke(f.root,'matrix-plan',[['role','missing']])).code,2);
  assert.equal((await invoke(f.root,'matrix-run',approval(plan))).code,4);
  assert.deepEqual(f.hits,[]);
  const run=await invoke(f.root,'matrix-run',[...approval(plan),...filter]);
  assert.equal(run.code,0,run.stderr);
  const report=validateAdvancedEvidence(JSON.parse(run.stdout));
  assert.deepEqual(report.omitted,[4]);assert.equal(report.schemaVersion,2);
  assert.equal(f.hits.length,3);
  assert.ok(renderAdvancedEvidence(report,'markdown').includes('Omitted cases: 4'));
  assert.ok(renderAdvancedEvidence(report,'junit').includes('skipped="1"'));
  assert.ok(vinculivoEnvelope(report).summary.includes('SKIP=1'));
  assert.throws(()=>validateAdvancedEvidence({...report,omitted:[3]}));
  const anonymous=JSON.parse((await invoke(f.root,'matrix-plan',[['identity','anonymous']])).stdout);
  assert.deepEqual(anonymous.cases.map(row=>row.index),[1,4]);
  assert.deepEqual(anonymous.omitted,[2,3]);
  const requested=[];
  const anonymousRun=await invoke(f.root,'matrix-run',[...approval(anonymous),['identity','anonymous']],alias=>{requested.push(alias);return tokens[alias];});
  assert.equal(anonymousRun.code,0,anonymousRun.stderr);
  assert.deepEqual(requested,['alice']);
  assert.deepEqual(validateAdvancedEvidence(JSON.parse(anonymousRun.stdout)).cases.map(row=>row.index),[1,4]);
  for(const secret of Object.values(tokens))assert.ok(!anonymousRun.stdout.includes(secret));
});
