import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,rm,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importWorkspaceContract } from '../packages/adapters/src/workspace-contract.ts';
async function setup(t){
  const root=await mkdtemp(join(tmpdir(),'contractivo-refs-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const path=join(root,'api.json');
  const api={openapi:'3.1.0','x-contractivo-local-references':true,paths:{'/items':{get:{responses:{200:{description:'ok',content:{'application/json':{schema:{$ref:'schema.json#/item'}}}}}}}}};
  await writeFile(path,JSON.stringify(api));await writeFile(join(root,'schema.json'),JSON.stringify({item:{type:'object',properties:{id:{$ref:'#/identifier'}},required:['id']},identifier:{type:'string'}}));
  return {root,path,api};
}
test('opt-in pure local JSON references bind every source and resolve nested fragments',async t=>{
  const f=await setup(t),first=await importWorkspaceContract(f.root,f.path);
  assert.deepEqual(first.diagnostics,[]);assert.equal(first.operations.length,1);
  await writeFile(join(f.root,'schema.json'),JSON.stringify({item:{type:'object',properties:{id:{type:'integer'}},required:['id']}}));
  const next=await importWorkspaceContract(f.root,f.path);assert.notEqual(next.source.sha256,first.source.sha256);
});
test('local reference graph rejects traversal, remote URLs, symlinks, cycles and schema rebasing',async t=>{
  const f=await setup(t),schema=f.api.paths['/items'].get.responses[200].content['application/json'].schema;
  for(const ref of ['../schema.json#/item','https://example.com/schema.json','%2e%2e/schema.json','schema.json#/missing']){
    schema.$ref=ref;await writeFile(f.path,JSON.stringify(f.api));await assert.rejects(importWorkspaceContract(f.root,f.path));
  }
  schema.$ref='schema.json#/item';await writeFile(f.path,JSON.stringify(f.api));
  await writeFile(join(f.root,'schema.json'),JSON.stringify({item:{$ref:'#/item'}}));await assert.rejects(importWorkspaceContract(f.root,f.path));
  await writeFile(join(f.root,'schema.json'),JSON.stringify({item:{$id:'another.json',type:'object'}}));await assert.rejects(importWorkspaceContract(f.root,f.path));
  if(process.platform!=='win32'){await rm(join(f.root,'schema.json'));await symlink(f.path,join(f.root,'schema.json'));await assert.rejects(importWorkspaceContract(f.root,f.path));}
});
