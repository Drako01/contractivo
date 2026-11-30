import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { boundRequestPreview } from '../packages/adapters/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { recordRun, renderEvidence, verifyEvidence, evidenceFilename } from '../packages/adapters/src/run-evidence.ts';
import { evidenceRow, evidenceVerdict, countEvidence, HISTORY_RETENTION_MS, compareEvidence } from '../packages/core/src/run-evidence.ts';
import { EvidenceHistory } from '../packages/extension/src/evidence-history.ts';

const secret='synthetic-private-canary-62';
const operation={
  parameters:[{in:'query',name:'q',required:true,schema:{type:'string'}}],
  responses:{200:{description:'ok',content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}},
};
const inventory=importOpenApiJson(JSON.stringify({openapi:'3.1.0',paths:{'/orders':{get:operation}}}),'private-contract.json');
const key=new Uint8Array(32).fill(7);
const now=Date.now();
function planFor(origin,time=now,value=secret,expected='200'){
  const environment=localEnvironment(origin);
  const request=boundRequestPreview(inventory,environment,inventory.operations[0].id,[{in:'query',name:'q',value}]);
  return createExecutionPlan('a'.repeat(32),inventory,environment,{...request,statusExpectation:expected,pointerExpectation:{pointer:'/ok',operator:'equals',operand:'true'}},time);
}
const result=(verdict='PASS',outcome='observed')=>{
  const pass={verdict,reason:verdict==='PASS'?'matched':'mismatch'};
  const skip={verdict:'SKIP',reason:'noExpectation'};
  return {observation:outcome==='observed'?{outcome,status:200,bytes:10}:{outcome},assertion:pass,media:pass,headers:skip,body:pass,schema:pass,manualStatus:pass,manualBody:skip,manualHeaders:[],pointer:pass,pointers:[pass]};
};
test('report contains bounded metadata and individual outcomes, never request inputs or assertion values',()=>{
  const plan=planFor('http://127.0.0.1:8080');
  const raw=result();raw.assertion={...raw.assertion,expected:[secret],actual:200};raw.observation={...raw.observation,body:secret,headers:{authorization:secret}};
  const entry=recordRun(plan,raw,now,now+1,key),r=entry.report;
  assert.equal(r.verdict,'PASS');assert.equal(r.executionStatus,'completed');assert.equal(r.counts.PASS,6);assert.equal(r.counts.SKIP,1);
  assert.equal(r.results.length,7);assert.equal(r.contractSha256,inventory.source.sha256);assert.ok(verifyEvidence(r));assert.ok(Object.isFrozen(r.results)&&Object.isFrozen(r.observation));
  for(const format of ['json','markdown','junit']){
    const exported=renderEvidence(r,format);
    for(const forbidden of [secret,'private-contract.json','127.0.0.1','/orders','/ok',entry.comparisonKey,'authorization'])assert.ok(!exported.includes(forbidden),forbidden);
    assert.ok(exported.includes(r.runId));assert.ok(exported.includes(r.digest));
  }
  assert.ok(!verifyEvidence({...r,verdict:'FAIL'}));
  assert.throws(()=>renderEvidence({...r,verdict:'FAIL'},'json'),/INVALID_EVIDENCE_EXPORT/);
  assert.throws(()=>evidenceFilename({...r,runId:'../../bad'},'json'),/INVALID_EVIDENCE_EXPORT/);
  assert.throws(()=>evidenceRow('attacker',raw.assertion),/INVALID_EVIDENCE_ROW/);
  assert.deepEqual(evidenceRow('declared-status',{verdict:'PASS',reason:secret}),{id:'declared-status',verdict:'INCONCLUSIVE',reason:'unsupported'});
});
test('skip, incomplete and missing results cannot fabricate pass; counts reconcile',()=>{
  const p=planFor('http://127.0.0.1:8080'),raw=result();raw.pointers=[];
  const report=recordRun(p,raw,now,now,key).report;
  assert.equal(report.verdict,'INCONCLUSIVE');assert.equal(report.counts.INCONCLUSIVE,1);
  assert.equal(Object.values(report.counts).reduce((sum,n)=>sum+n,0),report.results.length);
  assert.equal(evidenceVerdict([evidenceRow('declared-status',{verdict:'SKIP',reason:'noExpectation'})],{outcome:'observed',status:200,bytes:0}),'INCONCLUSIVE');
  assert.equal(evidenceVerdict([evidenceRow('declared-status',{verdict:'PASS',reason:'matched'})],{outcome:'cancelled'}),'INCONCLUSIVE');
  const cancelled=recordRun(p,result('INCONCLUSIVE','cancelled'),now,now,key).report;
  assert.equal(cancelled.executionStatus,'cancelled');assert.equal(cancelled.verdict,'INCONCLUSIVE');
  const junit=renderEvidence(cancelled,'junit');
  assert.ok(junit.includes('tests="8"'));assert.ok(junit.includes('errors="7"'));assert.ok(junit.includes('skipped="1"'));
  assert.equal(countEvidence(report.results).PASS,5);
});
test('baseline comparison uses exact private semantics independent of ephemeral timestamps and requires fixture confirmation',()=>{
  const h=new EvidenceHistory(),origin='http://127.0.0.1:8080';
  const first=h.append(planFor(origin),result(),now,now);
  assert.equal(h.chooseBaseline(first.runId,now),true);
  const next=h.append(planFor(origin,now+1),result('FAIL'),now+1,now+1);
  assert.equal(h.compareLatest(false,now+1).compatible,false);
  const compared=h.compareLatest(true,now+1);
  assert.equal(compared.compatible,true);assert.equal(compared.currentId,next.runId);
  assert.equal(compared.rows.find(x=>x.id==='manual-pointer-1').classification,'introduced');
  h.append(planFor(origin,now+2,'other'),result(),now+2,now+2);
  assert.equal(h.compareLatest(true,now+2).compatible,false);
  h.append(planFor(origin,now+3,secret,'201'),result(),now+3,now+3);
  assert.equal(h.compareLatest(true,now+3).compatible,false);
  assert.equal(h.chooseBaseline('unknown',now+3),false);
  h.clearBaseline();assert.equal(h.compareLatest(true,now+3),undefined);
});
test('comparisons classify stable, resolved, existing and unknown without claiming mutations comparable',()=>{
  const plan=planFor('http://127.0.0.1:8080'),a=recordRun(plan,result('FAIL'),now,now,key).report;
  const b=recordRun(plan,result('PASS'),now,now,key).report;
  assert.equal(compareEvidence(a,b,true).rows.find(x=>x.id==='declared-status').classification,'resolved');
  const c=recordRun(plan,result('FAIL'),now,now,key).report;
  assert.equal(compareEvidence(a,c,true).rows.find(x=>x.id==='declared-status').classification,'existing');
  const d=recordRun(plan,result(),now,now,key).report;
  assert.equal(compareEvidence(b,d,true).rows.find(x=>x.id==='declared-status').classification,'stable');
  assert.equal(compareEvidence(b,d,true).rows.find(x=>x.id==='declared-headers').classification,'unknown');
  assert.equal(compareEvidence({...b,method:'POST'},{...d,method:'POST'},true).compatible,false);
  assert.equal(compareEvidence(b,b,true).compatible,false);
});
test('retention evicts oldest report and baseline, and expires after 30 days',()=>{
  const h=new EvidenceHistory(),p=planFor('http://127.0.0.1:8080');
  const first=h.append(p,result(),now,now);h.chooseBaseline(first.runId,now);
  for(let i=1;i<=100;i++)h.append(p,result(),now+i,now+i);
  const view=h.view(now+100);assert.equal(view.reports.length,100);assert.equal(view.baselineId,undefined);
  assert.ok(!view.reports.some(x=>x.runId===first.runId));assert.equal(h.reports(now+100+HISTORY_RETENTION_MS+1).length,0);
});
test('real HTTP good and regressed response produces traceable comparison without retained payload',async(t)=>{
  let good=true,hits=0;
  const server=createServer((_req,res)=>{hits++;res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:good,private:secret}));});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port,h=new EvidenceHistory();
  const p=planFor(origin,Date.now()),a=h.append(p,await executeDeclaredAssertions(inventory,p,new AbortController().signal),p.createdAt,Date.now());
  assert.equal(a.results.find(x=>x.id==='manual-pointer-1').verdict,'PASS');h.chooseBaseline(a.runId,Date.now());good=false;
  const q=planFor(origin,Date.now()),b=h.append(q,await executeDeclaredAssertions(inventory,q,new AbortController().signal),q.createdAt,Date.now());
  assert.equal(b.results.find(x=>x.id==='manual-pointer-1').verdict,'FAIL');
  const comparison=h.compareLatest(true,Date.now());assert.equal(comparison.compatible,true);
  assert.equal(comparison.rows.find(x=>x.id==='manual-pointer-1').classification,'introduced');
  assert.equal(hits,2);assert.ok(!JSON.stringify(h.view(Date.now())).includes(secret));
});
