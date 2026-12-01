import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { releasePlan, releaseProblems } from '../scripts/release-plan.mjs';
import { verifyReleaseArtifact } from '../scripts/release-artifact.mjs';

const base={event:'push',ref:'refs/heads/main',version:'0.2.0',previous:'0.1.0'};
test('release planning only publishes increasing versions on main or exact manual confirmation',()=>{
  assert.deepEqual(releasePlan(base),{publish:true,version:'0.2.0'});
  assert.equal(releasePlan({...base,previous:'0.2.0'}).publish,false);
  assert.throws(()=>releasePlan({...base,previous:'1.0.0'}));
  assert.throws(()=>releasePlan({...base,previous:undefined}));
  assert.throws(()=>releasePlan({...base,ref:'refs/heads/feature'}));
  const manual={...base,event:'workflow_dispatch',requested:'0.2.0',confirmation:'PUBLISH_CONTRACTIVO'};
  assert.equal(releasePlan(manual).publish,true);
  for(const override of [{requested:'0.1.0'},{confirmation:'PUBLISH_VIVATIVO'},{version:'01.2.0'},{event:'pull_request'}])
    assert.throws(()=>releasePlan({...manual,...override}));
});
test('release requires prepared version and publisher identity',()=>{
  const manifest={name:'contractivo',publisher:'armotusitio',version:'0.2.0'};
  const input={manifest,version:'0.2.0',changelog:'# Changelog\n## 0.2.0 — 2026-11-30\n- Change\n'};
  assert.deepEqual(releaseProblems(input),[]);
  for(const change of [{changelog:'## Unreleased'},{changelog:'## 0.2.0 — Unreleased'},{manifest:{...manifest,private:true}},{manifest:{...manifest,publisher:'wrong'}}])
    assert.ok(releaseProblems({...input,...change}).length);
});
test('release artifact binds version, exact commit, file checksum and SBOM',()=>{
  const vsix=Buffer.from([0x50,0x4b,0x03,0x04,1,2,3]);
  const digest=createHash('sha256').update(vsix).digest('hex');
  const commit='a'.repeat(40);
  const args={version:'0.2.0',commit,recordedCommit:commit+'\n',manifest:{name:'contractivo',publisher:'armotusitio',version:'0.2.0'},vsix,
    checksum:digest+'  contractivo-0.2.0.vsix\n',sbom:{bomFormat:'CycloneDX',metadata:{component:{name:'contractivo',version:'0.2.0',hashes:[{alg:'SHA-256',content:digest}]}}}};
  assert.equal(verifyReleaseArtifact(args),digest);
  for(const override of [{recordedCommit:'b'.repeat(40)},{checksum:digest+'  wrong.vsix'},{vsix:Buffer.from([1,2,3])},{sbom:{}},{manifest:{...args.manifest,version:'0.1.0'}}])
    assert.throws(()=>verifyReleaseArtifact({...args,...override}));
});
