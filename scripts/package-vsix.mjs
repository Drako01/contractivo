import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, basename, isAbsolute } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ICON_PATH, verifyMarketplaceIcon } from './marketplace-icon.mjs';
const root=process.cwd(),extension=join(root,'packages/extension');
const manifest=JSON.parse(await readFile(join(extension,'package.json'),'utf8'));
if(manifest.name!=='contractivo'||manifest.publisher!=='armotusitio'||manifest.main!=='./dist/extension.cjs')throw new Error('Unexpected manifest');
const marketplaceIcon=verifyMarketplaceIcon(root,manifest);
const stage=await mkdtemp(join(tmpdir(),'contractivo-vsix-')),out=resolve('release-candidate');
try{
  await mkdir(join(stage,'dist'));await mkdir(join(stage,'assets'));await mkdir(out,{recursive:true});
  await copyFile(join(extension,'package.json'),join(stage,'package.json'));
  await copyFile(join(extension,'.vscodeignore'),join(stage,'.vscodeignore'));
  for(const name of await readdir(extension))if(/^package\.nls(?:\.[a-zA-Z-]+)?\.json$/u.test(name))await copyFile(join(extension,name),join(stage,name));
  await writeFile(join(stage,ICON_PATH),marketplaceIcon);
  await copyFile(join(extension,'assets/activity-bar.svg'),join(stage,'assets/activity-bar.svg'));
  await copyFile(join(extension,'dist/extension.cjs'),join(stage,'dist/extension.cjs'));
  await copyFile(join(root,'LICENSE'),join(stage,'LICENSE'));
  await copyFile(join(root,'CHANGELOG.md'),join(stage,'changelog.md'));
  const productReadme=await readFile(join(root,'README.md'),'utf8');
  const marketplaceReadme=productReadme.slice(productReadme.indexOf('Contractivo is a local-first')).replace(/!\[[^\]]*\]\([^)]*\)\n?/gu,'').replace(/^\*Illustrative.*\*\n?/gmu,'').replace(/\]\(docs\//gu,'](https://github.com/Drako01/contractivo/blob/main/docs/').replace(/\]\(LICENSE\)/gu,'](https://github.com/Drako01/contractivo/blob/main/LICENSE)');
  await writeFile(join(stage,'readme.md'),'# Contractivo\n\n'+marketplaceReadme);
  const yaml=join(root,'packages/adapters/node_modules/yaml');
  const dependency=JSON.parse(await readFile(join(yaml,'package.json'),'utf8'));
  await copyFile(join(yaml,'LICENSE'),join(stage,'THIRD-PARTY-yaml-LICENSE'));
  const vsix=join(out,'contractivo-'+manifest.version+'.vsix');
  const args=['dlx','@vscode/vsce@3.2.0','package','--no-dependencies','--out',vsix];
  // pnpm scripts expose the actual JS entrypoint; invoke Node directly to avoid
  // Windows .cmd shims, shell expansion and interpolated filesystem paths.
  const entry=process.env.npm_execpath;
  const direct=entry&&isAbsolute(entry)&&/\.(?:cjs|mjs|js)$/iu.test(entry);
  if(process.platform==='win32'&&!direct)throw new Error('Use pnpm package:vsix from the repository root');
  const p=direct
    ?spawnSync(process.execPath,[entry,...args],{cwd:stage,stdio:'inherit'})
    :spawnSync('pnpm',args,{cwd:stage,stdio:'inherit'});
  if(p.error||p.status!==0)throw new Error('VSIX packaging failed');
  const sha=createHash('sha256').update(await readFile(vsix)).digest('hex');
  await writeFile(vsix+'.sha256',sha+'  '+basename(vsix)+'\n');
  await writeFile(join(out,'sbom.cdx.json'),JSON.stringify({bomFormat:'CycloneDX',specVersion:'1.5',version:1,metadata:{component:{type:'application',name:manifest.name,version:manifest.version,licenses:[{license:{id:'MIT'}}],hashes:[{alg:'SHA-256',content:sha}]}},components:[{type:'library',name:'yaml',version:dependency.version,purl:'pkg:npm/yaml@'+dependency.version,licenses:[{license:{id:dependency.license}}]}]},null,2)+'\n');
  console.log('Candidate only; no publish action: '+vsix);
}finally{
  // Windows antivirus and child processes may briefly retain handles. Do not mask the packaging error.
  try{await rm(stage,{recursive:true,force:true,maxRetries:10,retryDelay:250});}
  catch(error){console.warn('Temporary VSIX staging cleanup failed:',error.code??'UNKNOWN');}
}
