import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { runCli } from '../packages/cli/src/commands.ts';
import { parseScenarioEvidence } from '../packages/adapters/src/scenario-evidence.ts';
async function invoke(root,args){let stdout='',stderr='';const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s});return {code,stdout,stderr};}
async function fixture(t,value){
  const root=await mkdtemp(join(tmpdir(),'contractivo-vars-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const hits=[];const server=createServer((req,res)=>{hits.push(req.url);if(req.url==='/source'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({id:value}));}else{res.writeHead(200);res.end();}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const contract={openapi:'3.1.0',paths:{'/source':{get:{responses:{200:{description:'ok',content:{'application/json':{schema:{type:'object',required:['id'],properties:{id:{type:'string'}}}}}}}}},
    '/item/{id}':{get:{parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}}],responses:{200:{description:'ok'}}}}}};
  await writeFile(join(root,'api.json'),JSON.stringify(contract));
  const base={schemaVersion:1,contract:'api.json',baseUrl,method:'GET',statusExpectation:'200'};
  await writeFile(join(root,'source.json'),JSON.stringify({...base,path:'/source'}));
  await writeFile(join(root,'verify.json'),JSON.stringify({...base,path:'/item/{id}',bindings:[{in:'path',name:'id',value:'synthetic-a'}]}));
  const scenario={schemaVersion:2,steps:[{id:'source',config:'source.json',capture:{name:'item',pointer:'/id',type:'string',allowed:['synthetic-a','synthetic-b']}},
    {id:'verify',config:'verify.json',dependsOn:['source'],bind:{variable:'item',in:'path',name:'id'}}]};
  await writeFile(join(root,'scenario.json'),JSON.stringify(scenario));
  return {root,hits,scenario};
}
const planArgs=['scenario-plan','--config','scenario.json'];
const runArgs=p=>['scenario-run','--config','scenario.json','--created-at',String(p.createdAt),'--approve',p.planSha256,'--allow-network','--json'];
test('finite dynamic capture selects only precompiled typed request variants and preserves privacy',async t=>{
  const f=await fixture(t,'synthetic-b'),planned=await invoke(f.root,planArgs);
  assert.equal(planned.code,0,planned.stderr);const plan=JSON.parse(planned.stdout);
  assert.equal(plan.schemaVersion,2);assert.equal(plan.steps[1].variantCount,2);assert.deepEqual(f.hits,[]);assert.ok(!planned.stdout.includes('synthetic-b'));
  const result=await invoke(f.root,runArgs(plan));assert.equal(result.code,0,result.stderr);
  assert.deepEqual(f.hits,['/source','/item/synthetic-b']);
  const report=parseScenarioEvidence(result.stdout);assert.equal(report.schemaVersion,2);assert.equal(report.steps[0].reason,'capturedReviewedValue');
  assert.ok(!result.stdout.includes('synthetic-a'));assert.ok(!result.stdout.includes('synthetic-b'));
});
test('unreviewed extracted values never become outbound targets',async t=>{
  const f=await fixture(t,'outside'),p=JSON.parse((await invoke(f.root,planArgs)).stdout);
  const result=await invoke(f.root,runArgs(p));assert.equal(result.code,3,result.stderr);assert.deepEqual(f.hits,['/source']);
  assert.deepEqual(parseScenarioEvidence(result.stdout).steps.map(row=>row.outcome),['INCONCLUSIVE','BLOCKED']);
});
test('dynamic definition rejects missing dependencies, unsafe pointers, and undeclared candidates',async t=>{
  const f=await fixture(t,'synthetic-a');
  for(const change of [
    {...f.scenario,steps:[f.scenario.steps[0],{...f.scenario.steps[1],dependsOn:[]}]},
    {...f.scenario,steps:[{...f.scenario.steps[0],capture:{...f.scenario.steps[0].capture,pointer:'/token'}},f.scenario.steps[1]]},
    {...f.scenario,steps:[{...f.scenario.steps[0],capture:{...f.scenario.steps[0].capture,allowed:['other']}},f.scenario.steps[1]]},
  ]){await writeFile(join(f.root,'scenario.json'),JSON.stringify(change));assert.equal((await invoke(f.root,planArgs)).code,2);}
  assert.deepEqual(f.hits,[]);
});
