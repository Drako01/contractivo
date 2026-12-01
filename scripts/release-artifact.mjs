import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validReleaseVersion } from './release-plan.mjs';

export function verifyReleaseArtifact({version,commit,manifest,vsix,checksum,recordedCommit,sbom}){
  if(!validReleaseVersion(version)||!/^[a-f0-9]{40}$/u.test(commit)||recordedCommit.trim()!==commit)throw new Error('RELEASE_SHA_MISMATCH');
  if(manifest.name!=='contractivo'||manifest.publisher!=='armotusitio'||manifest.version!==version)throw new Error('RELEASE_MANIFEST_MISMATCH');
  if(!Buffer.isBuffer(vsix)||vsix.length<4||vsix.readUInt32LE(0)!==0x04034b50)throw new Error('INVALID_VSIX');
  const digest=createHash('sha256').update(vsix).digest('hex');
  const filename='contractivo-'+version+'.vsix';
  if(checksum.trim()!==digest+'  '+filename)throw new Error('VSIX_CHECKSUM_MISMATCH');
  const component=sbom?.metadata?.component;
  if(sbom?.bomFormat!=='CycloneDX'||component?.name!=='contractivo'||component.version!==version||
    !component.hashes?.some(value=>value.alg==='SHA-256'&&value.content===digest))throw new Error('SBOM_MISMATCH');
  return digest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [version,commit]=process.argv.slice(2);
  if(!validReleaseVersion(version))throw new Error('INVALID_RELEASE_VERSION');
  const dir='release-candidate',filename='contractivo-'+version+'.vsix';
  const digest=verifyReleaseArtifact({version,commit,manifest:JSON.parse(readFileSync('packages/extension/package.json','utf8')),
    vsix:readFileSync(join(dir,filename)),checksum:readFileSync(join(dir,filename+'.sha256'),'utf8'),
    recordedCommit:readFileSync(join(dir,'git-sha.txt'),'utf8'),sbom:JSON.parse(readFileSync(join(dir,'sbom.cdx.json'),'utf8'))});
  console.log('Verified '+filename+' SHA-256 '+digest);
}
