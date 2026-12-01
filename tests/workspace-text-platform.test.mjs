import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, lstat, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sameWorkspaceFile, readWorkspaceText } from '../packages/adapters/src/workspace-text.ts';

const opened={dev:2147483667n,ino:19421773395341796n,size:12n,mtimeNs:123456789n,ctimeNs:123456790n};
test('Windows zero path device is a narrow exception, never a device or file substitution',()=>{
  const path={...opened,dev:0n};
  assert.equal(sameWorkspaceFile(path,opened,true),true);
  assert.equal(sameWorkspaceFile(path,opened),false);
  assert.equal(sameWorkspaceFile(opened,path,true),false);
  assert.equal(sameWorkspaceFile({...path,dev:8n},opened,true),false);
  for(const key of ['ino','size','mtimeNs','ctimeNs'])assert.equal(sameWorkspaceFile({...path,[key]:path[key]+1n},opened,true),false,key);
  assert.equal(sameWorkspaceFile({...path,ino:0n},{...opened,ino:0n},true),false);
  assert.equal(sameWorkspaceFile(opened,{...opened,dev:opened.dev+1n}),false);
  assert.equal(sameWorkspaceFile(opened,{...opened,ino:opened.ino+1n}),false);
});
test('real regular UTF-8 source opens on every platform without false SOURCE_CHANGED',async t=>{
  const root=await mkdtemp(join(tmpdir(),'contractivo-workspace-platform-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100}));
  const file=join(root,'source.json'),text='{"name":"contractivo"}';
  await writeFile(file,text);
  const pathStat=await lstat(file,{bigint:true}),handle=await open(file,'r');
  try{
    const handleStat=await handle.stat({bigint:true});
    assert.equal(sameWorkspaceFile(pathStat,handleStat,process.platform==='win32'),true,'path/handle identity');
  }finally{await handle.close();}
  assert.deepEqual(await readWorkspaceText(root,file,128),{text,source:'source.json'});
  await writeFile(file,Buffer.from([255]));
  await assert.rejects(readWorkspaceText(root,file,128),/INVALID_UTF8/);
});
