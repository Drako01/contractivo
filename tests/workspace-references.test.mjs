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

test('YAML entry expands mixed JSON/YML graphs and binds every source',async t=>{
  const f=await setup(t);
  const entry=join(f.root,'api.yaml');
  const yaml=`openapi: 3.1.0
x-contractivo-local-references: true
paths:
  /items:
    get:
      responses:
        "200":
          description: ok
          content:
            application/json:
              schema:
                $ref: schema.json#/item
`;
  await writeFile(entry,yaml);
  await writeFile(join(f.root,'schema.json'),JSON.stringify({item:{$ref:'types.yml#/item'}}));
  await writeFile(join(f.root,'types.yml'),'item:\n  type: object\n  properties:\n    id:\n      $ref: "#/identifier"\n  required: [id]\nidentifier:\n  type: string\n');
  const first=await importWorkspaceContract(f.root,entry);
  assert.deepEqual(first.diagnostics,[]);
  assert.equal(first.operations.length,1);
  assert.equal((await importWorkspaceContract(f.root,entry)).source.sha256,first.source.sha256);
  await writeFile(join(f.root,'types.yml'),'item:\n  type: object\n  properties:\n    id:\n      type: integer\n  required: [id]\n');
  const second=await importWorkspaceContract(f.root,entry);
  assert.deepEqual(second.diagnostics,[]);
  assert.notEqual(second.source.sha256,first.source.sha256);
});
test('JSON entry resolves YAML only with opt-in and fails closed on unsafe YAML',async t=>{
  const f=await setup(t);
  const schema=f.api.paths['/items'].get.responses[200].content['application/json'].schema;
  schema.$ref='schema.yaml#/item';
  const target=join(f.root,'schema.yaml');
  await writeFile(target,'item:\n  type: string\n');
  await writeFile(f.path,JSON.stringify(f.api));
  assert.deepEqual((await importWorkspaceContract(f.root,f.path)).diagnostics,[]);
  for(const bad of [
    'item: &a {type: string}\ncopy: *a',
    'item: {type: string}\nitem: {type: integer}',
    'item: !remote {type: string}',
    'item: {type: number, minimum: 1.5}',
    'item: {type: integer, minimum: 9007199254740993}',
    'item: {type: integer, minimum: 0x10}',
    'item: {type: integer, minimum: -0}',
    'item: {type: number, minimum: .inf}',
    'item: {$ref: "schema.yaml#/item"}',
    'item: {$ref: "../outside.yml#/item"}',
    'item: {$ref: "https://example.com/schema.yml#/item"}',
    'item: {$id: other.yml, type: string}',
    'item: {__proto__: {type: string}}',
    'item: {type: string}\n---\nitem: {type: integer}'
  ]){
    await writeFile(target,bad);
    await assert.rejects(importWorkspaceContract(f.root,f.path),undefined,'Unsafe YAML case: '+bad);
  }
  await rm(target);
  delete f.api['x-contractivo-local-references'];
  await writeFile(f.path,JSON.stringify(f.api));
  assert.ok((await importWorkspaceContract(f.root,f.path)).diagnostics.length>0);
});
test('mixed graph rejects aggregate byte and document budget before further reads',async t=>{
  const f=await setup(t);
  const schema=f.api.paths['/items'].get.responses[200].content['application/json'].schema;
  schema.$ref='s0.yaml#/item';
  await writeFile(f.path,JSON.stringify(f.api));
  for(let i=0;i<16;i++)await writeFile(join(f.root,'s'+i+'.yaml'),i===15?'item: {type: string}':'item: {$ref: "s'+(i+1)+'.yaml#/item"}');
  await assert.rejects(importWorkspaceContract(f.root,f.path),/UNSAFE_LOCAL_REFERENCE/);
  await writeFile(join(f.root,'s0.yaml'),'item: {type: string}\n#'+'x'.repeat(1024*1024));
  await assert.rejects(importWorkspaceContract(f.root,f.path),/DOCUMENT_LIMIT/);
});
