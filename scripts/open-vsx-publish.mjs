import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { validReleaseVersion } from './release-plan.mjs';

const [vsix,version]=process.argv.slice(2);
const manifest=JSON.parse(readFileSync('packages/extension/package.json','utf8'));
if(!validReleaseVersion(version)||manifest.version!==version||manifest.publisher!=='armotusitio'||manifest.name!=='contractivo'||
  vsix!=='release-candidate/contractivo-'+version+'.vsix')throw new Error('INVALID_OPEN_VSX_RELEASE');
const env={...process.env};delete env.OVSX_PAT;delete env.OVSX_TOKEN;
const result=spawnSync('pnpm',['dlx','ovsx@1.3.0','publish',vsix,'--skip-duplicate','--trusted-publishing'],{env,stdio:'inherit',timeout:600000});
if(result.error||result.status!==0)throw new Error('Open VSX publication failed; inspect registry and rerun explicitly');
const url='https://open-vsx.org/api/armotusitio/contractivo/'+version;
for(let attempt=0;attempt<20;attempt++){
  try{
    const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
    const body=response.ok?await response.json():null;
    if(body?.version===version&&!body.error){console.log('Open VSX version active');process.exit(0);}
  }catch{/* registry may still be processing */}
  if(attempt<19)await sleep(15000);
}
console.log('::warning title=Open VSX::Publication returned success but the exact version is not visible yet. Verify the registry before claiming availability.');
