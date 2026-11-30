import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { runCli } from '../packages/cli/src/commands.ts';
import { parseScenarioEvidence, scenarioDigest, renderScenarioEvidence } from '../packages/adapters/src/scenario-evidence.ts';
import { exportScenarioEvidenceFile } from '../packages/adapters/src/evidence-file.ts';
import { renderPanel,panelAction } from '../packages/extension/src/panel-html.ts';
import { summarizeScenario } from '../packages/extension/src/scenario-panel.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { runScenarioCommand } from '../packages/application/src/scenario-runner.ts';
const canary='private-synthetic-scenario-65';
async function invoke(root,args,now=Date.now,signal){
  let stdout='',stderr='';
  const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s},signal,now);
  return {code,stdout,stderr};
}
async function fixture(t){
  let fail=false,hits=0;
  const root=await mkdtemp(join(tmpdir(),'contractivo-regression-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const server=createServer((req,res)=>{hits++;res.writeHead(fail&&req.url==='/one'?400:200);res.end();});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  const names=['one','two','three'];
  const response={200:{description:'ok'},400:{description:'error'}};
  const paths=Object.fromEntries(names.map(name=>['/'+name,{get:{responses:response}}]));
  paths['/ambiguous']={get:{responses:{200:{description:'ok'},201:{description:'also ok'}}}};
  paths['/mutation']={post:{responses:response}};
  await writeFile(join(root,'api.json'),JSON.stringify({openapi:'3.1.0',paths}));
  for(const name of names)await writeFile(join(root,name+'.json'),JSON.stringify({schemaVersion:1,contract:'api.json',baseUrl:origin,method:'GET',path:'/'+name,statusExpectation:'200'}));
  await writeFile(join(root,'scenario.json'),JSON.stringify({schemaVersion:1,steps:names.map(name=>({id:name==='one'?canary:name,config:name+'.json',tags:name==='three'?['other']:['smoke']}))}));
  return {root,origin,setFail:v=>fail=v,hits:()=>hits};
}
async function run(root,scenario,config,tag){
  const prefix=scenario?'scenario-':'',tagArgs=tag?['--tag',tag]:[];
  const plan=JSON.parse((await invoke(root,[prefix+'plan','--config',config,...tagArgs])).stdout);
  const result=await invoke(root,[prefix+'run','--config',config,...tagArgs,'--created-at',String(plan.createdAt),'--approve',plan.planSha256,'--allow-network','--json']);
  assert.ok(result.stdout,result.stderr);return {plan,result};
}
const comparison=(scenario,config,a,b,tag)=>[scenario?'scenario-compare':'compare','--config',config,'--baseline','before.json','--current','after.json',
  '--baseline-created-at',String(a.plan.createdAt),'--current-created-at',String(b.plan.createdAt),'--trust-report','--equivalent-fixture',...(tag?['--tag',tag]:[])];
test('aggregate evidence round trips and rejects tampering even with recomputed digest',async(t)=>{
  const {root}=await fixture(t);
  const {result}=await run(root,true,'scenario.json','smoke');
  assert.equal(result.code,0,result.stderr);
  const report=parseScenarioEvidence(result.stdout);assert.deepEqual(report.omitted,[3]);
  assert.ok(!result.stdout.includes(canary));
  const signed=(value)=>{const {digest,...body}=value;return JSON.stringify({...body,digest:scenarioDigest(body)});};
  for(const change of [{exitCode:1},{omitted:[2]},{steps:[...report.steps,report.steps[0]]},
    {steps:[{...report.steps[0],reason:'secret'},report.steps[1]]},{steps:[{...report.steps[0],outcome:'FAIL'},report.steps[1]]},
    {secret:canary}])assert.throws(()=>parseScenarioEvidence(signed({...report,...change})));
  assert.throws(()=>parseScenarioEvidence(result.stdout.replace('"schemaVersion": 1','"schemaVersion": 1,"schemaVersion":1')));
  assert.throws(()=>parseScenarioEvidence(' '.repeat(131073)));
  await writeFile(join(root,'report.json'),result.stdout);
  assert.equal((await invoke(root,['scenario-gate','--input','report.json'])).code,4);
  assert.equal((await invoke(root,['scenario-gate','--input','report.json','--trust-report'])).code,0);
  for(const format of ['json','markdown','junit']){
    const output=await invoke(root,['scenario-report','--input','report.json','--format',format]);
    assert.equal(output.code,0,output.stderr);assert.ok(output.stdout.includes(report.digest));assert.ok(!output.stdout.includes(canary));
    const path=await exportScenarioEvidenceFile(root,report,format);
    assert.equal(await readFile(path,'utf8'),renderScenarioEvidence(report,format));
    await assert.rejects(exportScenarioEvidenceFile(root,report,format));
  }
  assert.match(renderScenarioEvidence(report,'junit'),/tests="3" failures="0" errors="0" skipped="1"/);
});
test('regression-only single and scenario comparisons require exact reconstruction and explicit trust',async(t)=>{
  const f=await fixture(t);
  for(const scenario of [false,true]){
    f.setFail(false);
    const config=scenario?'scenario.json':'one.json',tag=scenario?'smoke':undefined;
    const a=await run(f.root,scenario,config,tag);
    f.setFail(true);const b=await run(f.root,scenario,config,tag);
    assert.equal(a.result.code,0);assert.equal(b.result.code,1);
    await writeFile(join(f.root,'before.json'),a.result.stdout);await writeFile(join(f.root,'after.json'),b.result.stdout);
    const args=comparison(scenario,config,a,b,tag), hits=f.hits();
    assert.equal((await invoke(f.root,args.filter(x=>x!=='--equivalent-fixture'))).code,4);
    const introduced=await invoke(f.root,args);assert.equal(introduced.code,1,introduced.stderr);
    assert.ok(JSON.parse(introduced.stdout).rows.some(row=>row.classification==='introduced'));
    const c=await run(f.root,scenario,config,tag);await writeFile(join(f.root,'before.json'),b.result.stdout);await writeFile(join(f.root,'after.json'),c.result.stdout);
    const existing=await invoke(f.root,comparison(scenario,config,b,c,tag));assert.equal(existing.code,0,existing.stderr);
    assert.ok(JSON.parse(existing.stdout).rows.some(row=>row.classification==='existing'));
    assert.ok(f.hits()>hits);
    const original=await readFile(join(f.root,config),'utf8');
    await writeFile(join(f.root,config),original+' ');
    assert.equal((await invoke(f.root,comparison(scenario,config,b,c,tag))).code,3);
    await writeFile(join(f.root,config),original);
  }
});
test('scenario panel is localized, redacted, and unavailable without selected trusted root',async(t)=>{
  const {root}=await fixture(t);
  const {result}=await run(root,true,'scenario.json','smoke');
  const report=parseScenarioEvidence(result.stdout),summary=summarizeScenario(report,true);
  for(const lang of ['en','es','pt-br']){
    const labels=labelsFor(lang),nonce='b'.repeat(32);
    const html=renderPanel(nonce,labels,{trusted:true,hasWorkspace:true,project:'synthetic',scenario:summary});
    assert.ok(html.includes(labels.scenarioTitle));assert.ok(html.includes(labels.evidenceImportedSource));
    assert.ok(html.includes('id="scenario-review"'));assert.ok(html.includes('id="scenario-export"'));
    for(const secret of [canary,report.runId,report.digest,report.planSha256,'127.0.0.1'])assert.ok(!html.includes(secret),secret);
    const locked=renderPanel(nonce,labels,{trusted:false,hasWorkspace:true,project:'synthetic',scenario:summary});
    assert.ok(!locked.includes('id="scenario-review"'));
  }
  assert.equal(panelAction({action:'scenario-review'}),'scenario-review');
  assert.equal(panelAction({action:'scenario-review',path:'/outside'}),undefined);
});
test('host context guard prevents scenario traffic before execution and between requests',async(t)=>{
  const f=await fixture(t),plan=JSON.parse((await invoke(f.root,['scenario-plan','--config','scenario.json'])).stdout);
  const values=new Map([['config','scenario.json'],['created-at',String(plan.createdAt)],['approve',plan.planSha256],['allow-network','true']]);
  let output='';
  const code=await runScenarioCommand('scenario-run',values,f.root,{stdout:s=>output+=s,stderr:()=>{}},new AbortController().signal,Date.now,()=>f.hits()===0);
  assert.equal(code,4);assert.equal(f.hits(),1);
  assert.deepEqual(parseScenarioEvidence(output).steps.map(row=>row.outcome),['PASS','BLOCKED','BLOCKED']);
});
test('offline generator is seeded and bounded, excludes ambiguous and mutable operations',async(t)=>{
  const f=await fixture(t),args=['generate','--contract','api.json','--base-url',f.origin,'--seed','42','--limit','2'];
  const a=await invoke(f.root,args),b=await invoke(f.root,args);
  assert.equal(a.code,0,a.stderr);assert.equal(a.stdout,b.stdout);
  const report=JSON.parse(a.stdout);assert.equal(report.cases.length,2);assert.equal(report.eligible,3);assert.equal(report.excluded,2);
  assert.ok(report.cases.every(row=>row.config.method==='GET'&&row.config.statusExpectation==='200'));
  assert.equal(f.hits(),0);
  assert.equal((await invoke(f.root,args.map(x=>x===f.origin?'https://example.com':x))).code,2);
  assert.equal((await invoke(f.root,[...args.slice(0,-1),'9'])).code,2);
});
