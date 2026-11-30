import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm, symlink, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseEvidence, validateEvidence, evidenceDigest, EVIDENCE_LIMITATIONS, importEvidenceFile } from '../packages/adapters/src/evidence-validation.ts';
import { verifyEvidence, renderEvidence } from '../packages/adapters/src/run-evidence.ts';
import { strictEvidenceGate } from '../packages/core/src/evidence-gate.ts';
import { countEvidence, evidenceVerdict, HISTORY_RETENTION_MS } from '../packages/core/src/run-evidence.ts';
import { EvidenceHistory } from '../packages/extension/src/evidence-history.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel, panelAction } from '../packages/extension/src/panel-html.ts';
import { parseBoundedControlJson } from '../packages/adapters/src/bounded-json.ts';
import { readWorkspaceText } from '../packages/adapters/src/workspace-text.ts';

const now=Date.now();
const makeReport=(overrides={})=>{
  const results=['status','media','headers','body','schema'].map((id,i)=>({id:'declared-'+id,verdict:i===0?'PASS':'SKIP',reason:i===0?'matched':'noExpectation'}));
  const body={schemaVersion:1,kind:'single-request',runId:'a'.repeat(32),startedAt:now-1,finishedAt:now,contractSha256:'b'.repeat(64),planSha256:'c'.repeat(64),method:'GET',executionStatus:'completed',observation:{outcome:'observed',status:200,bytes:2},results,counts:countEvidence(results),verdict:'PASS',limitations:EVIDENCE_LIMITATIONS,...overrides};
  return {...body,digest:evidenceDigest(body)};
};
function rehash(report,changes){
  const {digest,...body}=report;
  const next={...body,...changes};
  return {...next,digest:createHash('sha256').update(JSON.stringify(next)).digest('hex')};
}
test('canonical evidence round trips in JSON regardless of outer field order',()=>{
  const report=makeReport(),raw=JSON.stringify(report,null,2),parsed=parseEvidence(raw);
  assert.deepEqual(parsed,report);
  assert.ok(Object.isFrozen(parsed)&&Object.isFrozen(parsed.results)&&Object.isFrozen(parsed.results[0])&&Object.isFrozen(parsed.counts));
  assert.deepEqual(validateEvidence(Object.fromEntries(Object.entries(report).reverse())),report);
  assert.ok(verifyEvidence(report));assert.equal(renderEvidence(parsed,'json'),raw+'\n');
  assert.ok(renderEvidence(parsed,'junit').includes('tests="5"'));
});
test('rehashing malicious unknown fields, conflicting counts, unsupported reasons and identifiers cannot authorize export',()=>{
  const report=makeReport();
  const changes=[
    {schemaVersion:2},{kind:'scenario'},{runId:'../../escape'},{startedAt:now+1},{finishedAt:now-2},
    {contractSha256:'bad'},{planSha256:'bad'},{method:'TRACE'},{executionStatus:'error'},
    {observation:{...report.observation,body:'secret-canary'}},{observation:{outcome:'redirect',status:200,bytes:0}},
    {observation:{outcome:'observed',status:302,bytes:0}},{observation:{outcome:'observed',status:200,bytes:1048577}},
    {results:report.results.slice(0,4)},{results:[...report.results,report.results[0]]},
    {results:[...report.results,{id:'manual-pointer-2',verdict:'PASS',reason:'matched'}]},
    {results:[{...report.results[0],reason:'<secret-canary>'},...report.results.slice(1)]},
    {results:[{...report.results[0],extra:'secret-canary'},...report.results.slice(1)]},
    {counts:{...report.counts,PASS:2}},{verdict:'FAIL'},{limitations:['secret-canary']},{url:'secret-canary'},
  ];
  for(const change of changes){
    const bad=rehash(report,change);
    assert.equal(verifyEvidence(bad),false,JSON.stringify(change));
    assert.throws(()=>renderEvidence(bad,'markdown'),/INVALID_EVIDENCE_EXPORT/);
    assert.throws(()=>parseEvidence(JSON.stringify(bad)),/INVALID_EVIDENCE/);
  }
});
test('duplicate keys, rounded numbers, oversized and invalid JSON fail closed',()=>{
  const raw=JSON.stringify(makeReport());
  for(const value of [raw.replace('"schemaVersion":1','"schemaVersion":1,"schemaVersion":1'),
    raw.replace('"schemaVersion":1','"schemaVersion":1,"\\u0073chemaVersion":1'),
    raw.replace('"schemaVersion":1','"schemaVersion":1.000000000000000001'),
    raw.replace('"schemaVersion":1','"schemaVersion":1e0'),
    raw.replace('"bytes":2','"bytes":2.000000000000000001'),raw+' '.repeat(32768),'[','null']){
    assert.throws(()=>parseEvidence(value),/INVALID_EVIDENCE/);
  }
  assert.deepEqual(parseBoundedControlJson('{"value":"1.23","integer":12}',100),{value:'1.23',integer:12});
  for(const value of ['{"x":-0}','{"x":1.2}','{"x":9007199254740992}','{"x":1,"x":1}']) assert.throws(()=>parseBoundedControlJson(value,100),/INVALID_CONTROL_JSON/);
});
test('strict gate distinguishes functional failure, absent evidence, transport errors, blocked and cancelled',()=>{
  const pass=makeReport();assert.equal(strictEvidenceGate(pass).exitCode,0);
  const changed=(verdict,reason,observation=pass.observation,executionStatus='completed')=>{
    const results=pass.results.map((row,i)=>i===0?{...row,verdict,reason}:row);
    return validateEvidence(makeReport({results,counts:countEvidence(results),verdict:evidenceVerdict(results,observation),observation,executionStatus}));
  };
  assert.equal(strictEvidenceGate(changed('FAIL','mismatch')).exitCode,1);
  assert.equal(strictEvidenceGate(changed('SKIP','noExpectation')).exitCode,3);
  assert.equal(strictEvidenceGate(changed('INCONCLUSIVE','notObserved')).exitCode,3);
  assert.equal(strictEvidenceGate(changed('UNSUPPORTED','unsupported')).exitCode,3);
  assert.equal(strictEvidenceGate(changed('INCONCLUSIVE','notObserved',{outcome:'timeout'},'error')).exitCode,3);
  assert.equal(strictEvidenceGate(changed('BLOCKED','notObserved',{outcome:'blocked'},'blocked')).exitCode,4);
  assert.equal(strictEvidenceGate(changed('CANCELLED','notObserved',{outcome:'cancelled'},'cancelled')).exitCode,130);
});
test('imported history is deduplicated, non-destructive, retained and never regression-comparable',()=>{
  const h=new EvidenceHistory(),a=makeReport(),b=makeReport({runId:'d'.repeat(32),startedAt:now,finishedAt:now+1});
  assert.equal(h.importReport(a,now),'added');assert.equal(h.importReport(a,now),'duplicate');
  assert.equal(h.provenance(a.runId),'imported');assert.ok(h.chooseBaseline(a.runId,now));
  assert.throws(()=>h.importReport(rehash(a,{planSha256:'e'.repeat(64)}),now),/EVIDENCE_ID_CONFLICT/);
  assert.throws(()=>h.importReport(b,now),/EVIDENCE_OUTSIDE_RETENTION/);
  assert.equal(h.reports(now).length,1);
  assert.equal(h.importReport(b,now+1),'added');assert.equal(h.compareLatest(true,now+1).compatible,false);
  assert.deepEqual(h.view(now+1).importedIds,[b.runId,a.runId]);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale),state={trusted:true,hasWorkspace:true,project:'sample',evidence:h.view(now+1)};
    // CSP nonce is public page metadata, not report evidence: keep all identifiers disjoint.
    const nonce='f'.repeat(32);
    assert.notEqual(nonce,a.runId);assert.notEqual(nonce,b.runId);
    const html=renderPanel(nonce,labels,state);
    assert.ok(html.includes(labels.evidenceImport));assert.ok(html.includes(labels.evidenceImportedSource));
    assert.ok(html.includes(a.runId));assert.ok(html.includes(b.runId));
    for(const restricted of [{...state,trusted:false},{...state,project:undefined}]){
      const locked=renderPanel(nonce,labels,restricted);
      assert.ok(locked.includes(nonce));
      assert.ok(!locked.includes(a.runId));assert.ok(!locked.includes(b.runId));
      assert.ok(!locked.includes('id="evidence-title"'));assert.ok(!locked.includes('id="evidence-import"'));
    }
    assert.ok(renderPanel(nonce,labels,{...state,evidence:undefined}).includes(labels.evidenceImport));
  }
  assert.equal(panelAction({action:'evidence-import'}),'evidence-import');assert.equal(panelAction({action:'evidence-import',file:'bad'}),undefined);
  assert.equal(h.reports(now+HISTORY_RETENTION_MS+2).length,0);
});
test('workspace evidence reader bounds size, UTF-8, extension, path and symlinks',async(t)=>{
  const root=await mkdtemp(join(tmpdir(),'contractivo-import-')),outside=await mkdtemp(join(tmpdir(),'contractivo-outside-'));
  t.after(()=>Promise.all([rm(root,{recursive:true,force:true}),rm(outside,{recursive:true,force:true})]));
  const report=makeReport(),text=JSON.stringify(report);
  await mkdir(join(root,'reports'));await writeFile(join(root,'reports','run.json'),text);
  assert.deepEqual(await importEvidenceFile(root,join(root,'reports','run.json')),report);
  await writeFile(join(outside,'run.json'),text);
  await assert.rejects(importEvidenceFile(root,join(outside,'run.json')),/OUTSIDE_WORKSPACE/);
  await writeFile(join(root,'bad.json'),Buffer.from([0xff,0xfe]));
  await assert.rejects(importEvidenceFile(root,join(root,'bad.json')),/INVALID_UTF8/);
  await writeFile(join(root,'large.json'),' '.repeat(32769));
  await assert.rejects(importEvidenceFile(root,join(root,'large.json')),/DOCUMENT_LIMIT/);
  await writeFile(join(root,'run.md'),text);await assert.rejects(importEvidenceFile(root,join(root,'run.md')),/INVALID_EVIDENCE/);
  await assert.rejects(readWorkspaceText(root,join(root,'reports'),32768),/UNSAFE_SOURCE/);
  if(process.platform!=='win32'){
    await symlink(join(outside,'run.json'),join(root,'alias.json'));await assert.rejects(importEvidenceFile(root,join(root,'alias.json')),/UNSAFE_SOURCE/);
    await symlink(outside,join(root,'alias-dir'));await assert.rejects(importEvidenceFile(root,join(root,'alias-dir','run.json')),/UNSAFE_SOURCE/);
  }
});
