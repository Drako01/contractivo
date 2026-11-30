import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { exportEvidenceFile } from '../packages/adapters/src/evidence-file.ts';
import { EVIDENCE_LIMITATIONS } from '../packages/adapters/src/evidence-validation.ts';
import { evidenceFilename, renderEvidence } from '../packages/adapters/src/run-evidence.ts';

const body={schemaVersion:1,kind:'single-request',runId:'a'.repeat(32),startedAt:0,finishedAt:1,contractSha256:'b'.repeat(64),planSha256:'c'.repeat(64),method:'GET',executionStatus:'completed',observation:{outcome:'observed',status:200,bytes:2},results:[{id:'declared-status',verdict:'PASS',reason:'matched'},...['media','headers','body','schema'].map(id=>({id:'declared-'+id,verdict:'SKIP',reason:'noExpectation'}))],counts:{PASS:1,FAIL:0,INCONCLUSIVE:0,BLOCKED:0,SKIP:4,CANCELLED:0,UNSUPPORTED:0},verdict:'PASS',limitations:EVIDENCE_LIMITATIONS};
const report={...body,digest:createHash('sha256').update(JSON.stringify(body)).digest('hex')};
test('atomic new-file export matches reviewed content for all formats and refuses overwrite',async(t)=>{
  const root=await mkdtemp(join(tmpdir(),'contractivo-evidence-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  for(const format of ['json','markdown','junit']){
    const file=await exportEvidenceFile(root,report,format);
    assert.equal(await readFile(file,'utf8'),renderEvidence(report,format));
    await assert.rejects(exportEvidenceFile(root,report,format));
    assert.equal(await readFile(file,'utf8'),renderEvidence(report,format));
  }
  assert.equal((await readdir(root)).length,3);
  assert.ok((await readdir(root)).every(name=>!name.endsWith('.tmp')));
});
test('export rejects untrusted root, tampered digest, relative paths and existing symlinks',async(t)=>{
  const root=await mkdtemp(join(tmpdir(),'contractivo-evidence-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await assert.rejects(exportEvidenceFile(root,report,'json',()=>false),/UNSAFE_EXPORT_ROOT/);
  await assert.rejects(exportEvidenceFile('relative',report,'json'),/UNSAFE_EXPORT_ROOT/);
  await assert.rejects(exportEvidenceFile(root,{...report,digest:'0'.repeat(64)},'json'),/INVALID_EVIDENCE_EXPORT/);
  assert.deepEqual(await readdir(root),[]);
  const existing=join(root,'existing');await writeFile(existing,'preserve');
  if(process.platform!=='win32'){
    const target=join(root,evidenceFilename(report,'json'));await symlink(existing,target);
    await assert.rejects(exportEvidenceFile(root,report,'json'));
    assert.equal(await readFile(existing,'utf8'),'preserve');
    await symlink(root,join(root,'alias'));
    await assert.rejects(exportEvidenceFile(join(root,'alias'),report,'markdown'),/UNSAFE_EXPORT_ROOT/);
  }
  assert.ok((await readdir(root)).every(name=>!name.endsWith('.tmp')));
});
