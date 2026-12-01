import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli } from '../packages/cli/src/commands.ts';
async function invoke(root,args){let stdout='',stderr='';const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s});return {code,stdout,stderr};}
test('durable profiles require explicit writes, exact revision and loopback-only targets',async t=>{
  const root=await mkdtemp(join(tmpdir(),'contractivo-profiles-'));t.after(()=>rm(root,{recursive:true,force:true}));
  assert.equal((await invoke(root,['profile-init'])).code,4);
  let result=await invoke(root,['profile-init','--write']);assert.equal(result.code,0,result.stderr);
  const first=JSON.parse(result.stdout).sha256;
  const put=(url,sha)=>invoke(root,['profile-put','--id','demo','--base-url',url,'--expect',sha,'--write']);
  assert.equal((await put('https://example.com:443',first)).code,2);
  result=await put('http://127.0.0.1:8080',first);assert.equal(result.code,0,result.stderr);
  const next=JSON.parse(result.stdout).sha256;
  assert.equal((await put('http://127.0.0.1:9999',first)).code,2);
  assert.deepEqual(JSON.parse((await invoke(root,['profile-list'])).stdout).store.profiles,[{id:'demo',baseUrl:'http://127.0.0.1:8080'}]);
  const deleted=await invoke(root,['profile-delete','--id','demo','--expect',next,'--write']);assert.equal(deleted.code,0,deleted.stderr);
  assert.deepEqual(JSON.parse(await readFile(join(root,'contractivo-environments.json'),'utf8')).profiles,[]);
});
