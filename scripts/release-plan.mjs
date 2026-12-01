import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const manifestPath = 'packages/extension/package.json';
export const validReleaseVersion = value => typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u.test(value);
function isGreater(a,b) {
  const left=a.split('.').map(BigInt),right=b.split('.').map(BigInt);
  for(let i=0;i<3;i++) if(left[i]!==right[i])return left[i]>right[i];
  return false;
}
export function releasePlan({event,ref,version,previous,requested,confirmation}) {
  if(ref!=='refs/heads/main'||!validReleaseVersion(version))throw new Error('INVALID_RELEASE_CONTEXT');
  if(event==='workflow_dispatch'){
    if(confirmation!=='PUBLISH_CONTRACTIVO'||requested!==version)throw new Error('INVALID_RELEASE_CONFIRMATION');
    return {publish:true,version};
  }
  if(event!=='push'||!validReleaseVersion(previous))throw new Error('INVALID_RELEASE_HISTORY');
  if(previous===version)return {publish:false,version};
  if(!isGreater(version,previous))throw new Error('RELEASE_VERSION_MUST_INCREASE');
  return {publish:true,version};
}
export function releaseProblems({manifest,changelog,version}) {
  const problems=[];
  if(!validReleaseVersion(version)||manifest.version!==version)problems.push('Manifest version mismatch');
  if(manifest.name!=='contractivo'||manifest.publisher!=='armotusitio'||manifest.private===true)problems.push('Invalid extension identity or private manifest');
  const heading=changelog.split(/\r?\n/u).find(line=>line===('## '+version)||line.startsWith('## '+version+' '));
  if(!heading||/unreleased/iu.test(heading))problems.push('A prepared CHANGELOG.md release section is required');
  return problems;
}
function main(env){
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
  let previous;
  if(env.EVENT==='push'){
    if(!/^[a-f0-9]{40}$/u.test(env.BEFORE??'')||/^0+$/u.test(env.BEFORE))throw new Error('INVALID_RELEASE_HISTORY');
    previous=JSON.parse(execFileSync('git',['show',env.BEFORE+':'+manifestPath],{encoding:'utf8'})).version;
  }
  const plan=releasePlan({event:env.EVENT,ref:env.REF,version:manifest.version,previous,requested:env.REQUESTED,confirmation:env.CONFIRMATION});
  if(plan.publish){
    const problems=releaseProblems({manifest,changelog:readFileSync('CHANGELOG.md','utf8'),version:plan.version});
    if(problems.length)throw new Error(problems.join('; '));
  }
  if(env.GITHUB_OUTPUT)appendFileSync(env.GITHUB_OUTPUT,'publish='+plan.publish+'\nversion='+plan.version+'\n');
  console.log('Release plan: '+plan.version+'; publish='+plan.publish);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main(process.env);
