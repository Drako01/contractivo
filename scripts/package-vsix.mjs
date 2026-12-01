import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root=process.cwd(),extension=join(root,'packages/extension');
const manifest=JSON.parse(await readFile(join(extension,'package.json'),'utf8'));
if(manifest.name!=='contractivo'||manifest.publisher!=='armotusitio'||manifest.main!=='./dist/extension.cjs')throw new Error('Unexpected manifest');
const stage=await mkdtemp(join(tmpdir(),'contractivo-vsix-')),out=resolve('release-candidate');
try{
  await mkdir(join(stage,'dist'));await mkdir(join(stage,'assets'));await mkdir(out,{recursive:true});
  await copyFile(join(extension,'package.json'),join(stage,'package.json'));
  for(const name of await readdir(extension))if(/^package\.nls(?:\.[a-zA-Z-]+)?\.json$/u.test(name))await copyFile(join(extension,name),join(stage,name));
  for(const name of ['icon.png','activity-bar.svg'])await copyFile(join(extension,'assets',name),join(stage,'assets',name));
  await copyFile(join(extension,'dist/extension.cjs'),join(stage,'dist/extension.cjs'));
  await copyFile(join(root,'LICENSE'),join(stage,'LICENSE'));
  await writeFile(join(stage,'README.md'),'# Contractivo\n\nLocal-first REST contract verification and redacted evidence for Visual Studio Code. Review exact plans before executing synthetic disposable tests. By [ArmoTuSitio](https://armotusitio.com.ar).\n\n[Source and documentation](https://github.com/Drako01/contractivo).\n');
  const yaml=join(root,'packages/adapters/node_modules/yaml');
  const dependency=JSON.parse(await readFile(join(yaml,'package.json'),'utf8'));
  await copyFile(join(yaml,'LICENSE'),join(stage,'THIRD-PARTY-yaml-LICENSE'));
  const vsix=join(out,'contractivo-'+manifest.version+'.vsix');
  if(process.platform==='win32')throw new Error('Run packaging on Linux or macOS; cross-platform verification is separate');
  const p=spawnSync('pnpm',['dlx','@vscode/vsce@3.2.0','package','--no-dependencies','--out',vsix],{cwd:stage,stdio:'inherit'});
  if(p.error||p.status!==0)throw new Error('VSIX packaging failed');
  const sha=createHash('sha256').update(await readFile(vsix)).digest('hex');
  await writeFile(vsix+'.sha256',sha+'  '+basename(vsix)+'\n');
  await writeFile(join(out,'sbom.cdx.json'),JSON.stringify({bomFormat:'CycloneDX',specVersion:'1.5',version:1,metadata:{component:{type:'application',name:manifest.name,version:manifest.version,licenses:[{license:{id:'MIT'}}],hashes:[{alg:'SHA-256',content:sha}]}},components:[{type:'library',name:'yaml',version:dependency.version,purl:'pkg:npm/yaml@'+dependency.version,licenses:[{license:{id:dependency.license}}]}]},null,2)+'\n');
  console.log('Candidate only; no publish action: '+vsix);
}finally{await rm(stage,{recursive:true,force:true});}
