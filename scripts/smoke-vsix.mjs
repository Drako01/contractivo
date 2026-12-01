import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { ICON_PATH, validateMarketplaceIcon } from './marketplace-icon.mjs';

const manifest=JSON.parse(await readFile('packages/extension/package.json','utf8'));
const vsix=resolve('release-candidate/contractivo-'+manifest.version+'.vsix');
const executable=await downloadAndUnzipVSCode('1.99.0');
const root=await mkdtemp(join(tmpdir(),'contractivo-installed-vsix-'));
function run(file,args,options={}){
  const result=spawnSync(file,args,{stdio:'inherit',timeout:240000,...options});
  if(result.error||result.status!==0)throw new Error('VSIX smoke command failed: '+file);
}
try{
  const extensions=join(root,'extensions'),profile=join(root,'profile');
  await mkdir(extensions);await mkdir(profile);
  const cli=join(dirname(executable),'bin','code');
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  run(cli,['--install-extension',vsix,'--force','--extensions-dir',extensions,'--user-data-dir',profile,'--no-sandbox'],{env});
  const installed=(await readdir(extensions)).filter(name=>name.startsWith('armotusitio.contractivo-'));
  assert.equal(installed.length,1);
  const path=join(extensions,installed[0]);
  const packaged=JSON.parse(await readFile(join(path,'package.json'),'utf8'));
  for(const key of ['publisher','name','version','main','icon'])assert.equal(packaged[key],manifest[key]);
  validateMarketplaceIcon(packaged,await readFile(join(path,ICON_PATH)),await readFile('branding/assets/contractivo-icon-256.png'));
  console.log('Installed VSIX Marketplace icon 256x256 PASS');
  run(process.execPath,['tests/extension-host/run.mjs'],{env:{...env,CONTRACTIVO_EXTENSION_PATH:path}});
  console.log('Installed VSIX and packaged Extension Host smoke PASS');
}finally{await rm(root,{recursive:true,force:true,maxRetries:10});}
