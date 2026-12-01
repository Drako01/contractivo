import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,readFile,rm,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli } from '../packages/cli/src/commands.ts';
async function invoke(root,command,args=[]){let stdout='',stderr='';const code=await runCli([command,'--catalog','demo',...args],root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s});return {code,stdout,stderr};}
async function setup(t){const root=await mkdtemp(join(tmpdir(),'contractivo-catalog-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'scenario.json'),JSON.stringify({schemaVersion:1,steps:[{id:'read',config:'read.json',tags:['smoke']}]}));return root;}
test('catalog persists scenario CRUD and search across independent CLI calls with exact optimistic lease',async t=>{
  const root=await setup(t);
  assert.equal((await invoke(root,'catalog-init')).code,4);
  let result=await invoke(root,'catalog-init',['--write']);assert.equal(result.code,0,result.stderr);
  let sha=JSON.parse(result.stdout).sha256;
  const write=async(command,args)=>{const result=await invoke(root,command,[...args,'--expect',sha,'--write']);assert.equal(result.code,0,result.stderr);sha=JSON.parse(result.stdout).sha256;};
  await write('catalog-add',['--id','alpha','--input','scenario.json']);
  assert.equal((await invoke(root,'catalog-add',['--id','beta','--input','scenario.json','--write','--expect','0'.repeat(64)])).code,4);
  await write('catalog-duplicate',['--id','alpha','--new-id','beta']);
  const filtered=JSON.parse((await invoke(root,'catalog-list',['--query','bet','--tag','smoke'])).stdout);
  assert.deepEqual(filtered.scenarios.map(row=>row.id),['beta']);
  await writeFile(join(root,'scenario.json'),JSON.stringify({schemaVersion:1,steps:[{id:'new',config:'new.json'}]}));
  await write('catalog-edit',['--id','beta','--input','scenario.json']);
  assert.equal(JSON.parse((await invoke(root,'catalog-get',['--id','beta'])).stdout).steps[0].id,'new');
  await write('catalog-delete',['--id','alpha']);
  assert.deepEqual(JSON.parse((await invoke(root,'catalog-list')).stdout).scenarios.map(row=>row.id),['beta']);
  assert.equal((await invoke(root,'catalog-init',['--write'])).code,2);
});
test('catalog rejects malformed input, collisions, stale concurrent writes and symlink roots without modifying existing bytes',async t=>{
  const root=await setup(t),created=await invoke(root,'catalog-init',['--write']),sha=JSON.parse(created.stdout).sha256;
  const path=join(root,'contractivo-catalog-demo.json'),before=await readFile(path,'utf8');
  await writeFile(join(root,'invalid.json'),'{"schemaVersion":1,"steps":[],"script":"unsafe"}');
  assert.equal((await invoke(root,'catalog-add',['--id','alpha','--input','invalid.json','--expect',sha,'--write'])).code,2);
  assert.equal(await readFile(path,'utf8'),before);
  const writes=await Promise.all(['alpha','beta'].map(id=>invoke(root,'catalog-add',['--id',id,'--input','scenario.json','--expect',sha,'--write'])));
  assert.equal(writes.filter(result=>result.code===0).length,1);
  if(process.platform!=='win32'){const alias=join(root,'alias.json');await symlink(join(root,'scenario.json'),alias);
    const current=JSON.parse((await invoke(root,'catalog-list')).stdout).sha256;
    assert.equal((await invoke(root,'catalog-add',['--id','unsafe','--input','alias.json','--expect',current,'--write'])).code,2);}
});
