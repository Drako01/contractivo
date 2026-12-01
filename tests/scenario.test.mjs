import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { parseScenario, selectScenario, scenarioExit } from '../packages/core/src/scenario.ts';
import { workspaceRelative } from '../packages/cli/src/config.ts';
import { runCli } from '../packages/cli/src/commands.ts';
const definition = { schemaVersion: 1, steps: [
  { id: 'first', config: 'first.json' },
  { id: 'second', config: 'second.json', dependsOn: ['first'], tags: ['smoke'] },
  { id: 'third', config: 'third.json', tags: ['other'] },
] };
test('strict scenario DSL validates ordered dependencies and closes selection over prerequisites', () => {
  const scenario = parseScenario(definition, workspaceRelative);
  assert.deepEqual(selectScenario(scenario, 'smoke').map(x => [x.index, x.prerequisite]), [[1,true],[2,false]]);
  assert.deepEqual(selectScenario(scenario).map(x => x.index), [1,2,3]);
  assert.throws(() => selectScenario(scenario,'unknown'));
  for (const steps of [[], [...definition.steps, definition.steps[0]],
    [{...definition.steps[0], dependsOn:['second']}], [{...definition.steps[0], config:'../secret.json'}],
    [{...definition.steps[0], script:'arbitrary'}], [{...definition.steps[0], tags:['x','x']}],
    Array.from({length:9},(_,i)=>({id:'step-'+i,config:'a.json'}))]) {
    assert.throws(() => parseScenario({schemaVersion:1,steps},workspaceRelative));
  }
  assert.equal(scenarioExit(['PASS','BLOCKED'],false,false),3);
  assert.equal(scenarioExit(['FAIL','BLOCKED'],false,false),1);
  assert.equal(scenarioExit(['PASS'],false,true),4);
  assert.equal(scenarioExit(['PASS'],true,false),130);
});
async function invoke(root,args,now=Date.now,signal) {
  let stdout='',stderr='';
  const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s},signal,now);
  return {code,stdout,stderr};
}
async function fixture(t, handler) {
  const hits=[];
  const root=await mkdtemp(join(tmpdir(),'contractivo-scenario-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const server=createServer(async(req,res)=>{
    hits.push(req.url);
    await handler(req,res,root);
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const names=['first','second','third'];
  const contract={openapi:'3.1.0',paths:Object.fromEntries(names.map(name=>['/'+name,{get:{responses:{200:{description:'ok'},400:{description:'bad'}}}}]))};
  await writeFile(join(root,'api.json'),JSON.stringify(contract));
  for(const name of names) await writeFile(join(root,name+'.json'),JSON.stringify({schemaVersion:1,contract:'api.json',baseUrl,method:'GET',path:'/'+name,statusExpectation:'200'}));
  await writeFile(join(root,'scenario.json'),JSON.stringify(definition));
  return {root,hits};
}
const planArgs=(tag)=>['scenario-plan','--config','scenario.json',...(tag?['--tag',tag]:[])];
const runArgs=(plan,tag)=>['scenario-run','--config','scenario.json',...(tag?['--tag',tag]:[]),'--created-at',String(plan.createdAt),'--approve',plan.planSha256,'--allow-network','--json'];
test('scenario selection is offline, redacted, explicit and executes selected prerequisites in order',async(t)=>{
  const {root,hits}=await fixture(t,(_req,res)=>{res.writeHead(200);res.end();});
  const now=Date.now(), result=await invoke(root,planArgs('smoke'),()=>now);
  assert.equal(result.code,0,result.stderr);
  const plan=JSON.parse(result.stdout);assert.equal(plan.requestCount,2);assert.deepEqual(plan.omitted,[3]);
  assert.deepEqual(hits,[]);assert.ok(!result.stdout.includes('first.json'));assert.ok(!result.stdout.includes('127.0.0.1'));
  assert.equal((await invoke(root,planArgs('smoke'),()=>now)).stdout,result.stdout);
  assert.equal((await invoke(root,runArgs(plan,'smoke').filter(x=>x!=='--allow-network'),()=>now)).code,4);
  assert.equal((await invoke(root,runArgs(plan,'other'),()=>now)).code,4);
  assert.equal((await invoke(root,runArgs(plan,'smoke'),()=>now+300000)).code,4);
  assert.deepEqual(hits,[]);
  const run=await invoke(root,runArgs(plan,'smoke'),()=>now);
  assert.equal(run.code,0,run.stderr);assert.deepEqual(hits,['/first','/second']);
  const {digest,...report}=JSON.parse(run.stdout);
  assert.equal(digest,createHash('sha256').update(JSON.stringify(report)).digest('hex'));
  assert.deepEqual(report.steps.map(x=>x.outcome),['PASS','PASS']);
  assert.ok(!run.stdout.includes('/first'));assert.ok(!run.stdout.includes('first.json'));
});
test('failed dependency blocks consumers but independent selected steps still run',async(t)=>{
  const {root,hits}=await fixture(t,(req,res)=>{res.writeHead(req.url==='/first'?400:200);res.end();});
  const plan=JSON.parse((await invoke(root,planArgs())).stdout);
  const run=await invoke(root,runArgs(plan));
  assert.equal(run.code,1,run.stderr);
  assert.deepEqual(hits,['/first','/third']);
  const report=JSON.parse(run.stdout);
  assert.deepEqual(report.steps.map(x=>x.outcome),['FAIL','BLOCKED','PASS']);
  assert.equal(report.steps[1].reason,'dependencyNotPassed');
  assert.equal(report.steps[1].evidence,undefined);
});
test('source modification during scenario stops all remaining IO and returns blocked evidence',async(t)=>{
  const {root,hits}=await fixture(t,async(req,res,root)=>{
    if(req.url==='/first') await writeFile(join(root,'second.json'),'{}');
    res.writeHead(200);res.end();
  });
  const plan=JSON.parse((await invoke(root,planArgs())).stdout);
  const run=await invoke(root,runArgs(plan));
  assert.equal(run.code,4,run.stderr);assert.deepEqual(hits,['/first']);
  assert.deepEqual(JSON.parse(run.stdout).steps.map(x=>x.outcome),['PASS','BLOCKED','BLOCKED']);
});
test('scenario cancellation and invalid definitions perform no traffic',async(t)=>{
  const {root,hits}=await fixture(t,(_req,res)=>{res.writeHead(200);res.end();});
  const plan=JSON.parse((await invoke(root,planArgs())).stdout);
  const controller=new AbortController();controller.abort();
  assert.equal((await invoke(root,runArgs(plan),Date.now,controller.signal)).code,130);
  await writeFile(join(root,'scenario.json'),'{"schemaVersion":1,"schemaVersion":1,"steps":[]}');
  assert.equal((await invoke(root,planArgs())).code,2);
  assert.deepEqual(hits,[]);
});

test('step and operation selectors intersect tags, include prerequisites and bind exact approval',async t=>{
  const {root,hits}=await fixture(t,(_req,res)=>{res.writeHead(200);res.end();});
  const byStep=['--step','second'],byOperation=['--operation','GET /second'];
  const now=Date.now(),clock=()=>now;
  const result=await invoke(root,[...planArgs('smoke'),...byOperation],clock);
  assert.equal(result.code,0,result.stderr);
  const plan=JSON.parse(result.stdout);
  assert.deepEqual(plan.omitted,[3]);
  assert.deepEqual(plan.steps.map(s=>[s.index,s.prerequisite]),[[1,true],[2,false]]);
  assert.ok(!result.stdout.includes('/second'));
  assert.equal((await invoke(root,[...planArgs('other'),...byOperation],clock)).code,2);
  assert.equal((await invoke(root,[...planArgs(), '--step','missing'],clock)).code,2);
  assert.equal((await invoke(root,[...planArgs(), '--operation','POST /second'],clock)).code,2);
  assert.equal((await invoke(root,[...runArgs(plan,'smoke'),...byStep],clock)).code,4);
  assert.deepEqual(hits,[]);
  const run=await invoke(root,[...runArgs(plan,'smoke'),...byOperation],clock);
  assert.equal(run.code,0,run.stderr);
  assert.deepEqual(hits,['/first','/second']);
  const stepPlan=await invoke(root,[...planArgs(),...byStep],clock);
  assert.equal(stepPlan.code,0,stepPlan.stderr);
  assert.deepEqual(JSON.parse(stepPlan.stdout).omitted,[3]);
});
