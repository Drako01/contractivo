import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { runCli } from '../packages/cli/src/commands.ts';
async function invoke(root,args){let stdout='',stderr='';const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s});return {code,stdout,stderr};}
async function fixture(t,{exists=false,badCreate=false,badCleanup=false}={}){
  const root=await mkdtemp(join(tmpdir(),'contractivo-fixture-'));t.after(()=>rm(root,{recursive:true,force:true}));
  let present=exists;const hits=[];
  const server=createServer((req,res)=>{hits.push(req.method+' '+req.url);req.resume();req.on('end',()=>{
    if(req.method==='POST'){present=true;res.writeHead(badCreate?400:201);}
    else if(req.method==='DELETE'){if(!badCleanup)present=false;res.writeHead(badCleanup?500:204);}
    else res.writeHead(present?200:404);res.end();
  });});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const response=statuses=>Object.fromEntries(statuses.map(status=>[status,{description:'synthetic'}]));
  const pathParameter={in:'path',name:'id',required:true,schema:{type:'string'}};
  const contract={openapi:'3.1.0',paths:{'/items':{post:{'x-contractivo-disposable':true,requestBody:{required:true,content:{'application/json':{schema:{type:'object',required:['id'],properties:{id:{type:'string'}},additionalProperties:false}}}},responses:response([201,400])}},
    '/items/{id}':{get:{parameters:[pathParameter],responses:response([200,404])},delete:{'x-contractivo-disposable':true,parameters:[pathParameter],responses:response([204,500])}}}};
  await writeFile(join(root,'api.json'),JSON.stringify(contract));
  const base={schemaVersion:1,contract:'api.json',baseUrl,path:'/items/{id}',bindings:[{in:'path',name:'id',value:'synthetic-65'}]};
  const configs={precondition:{...base,method:'GET',statusExpectation:'404'},create:{schemaVersion:2,disposable:true,contract:'api.json',baseUrl,path:'/items',method:'POST',jsonBody:'{"id":"synthetic-65"}',statusExpectation:'201'},
    verify:{...base,method:'GET',statusExpectation:'200'},cleanup:{...base,schemaVersion:2,disposable:true,method:'DELETE',statusExpectation:'204'},absence:{...base,method:'GET',statusExpectation:'404'}};
  for(const [phase,config] of Object.entries(configs))await writeFile(join(root,phase+'.json'),JSON.stringify(config));
  await writeFile(join(root,'fixture.json'),JSON.stringify({schemaVersion:1,disposable:true,...Object.fromEntries(Object.keys(configs).map(key=>[key,key+'.json']))}));
  return {root,hits,present:()=>present};
}
async function plan(root){const result=await invoke(root,['fixture-plan','--config','fixture.json']);assert.equal(result.code,0,result.stderr);return JSON.parse(result.stdout);}
const args=p=>['fixture-run','--config','fixture.json','--created-at',String(p.createdAt),'--approve',p.planSha256,'--allow-network','--allow-mutation','--confirm-cleanup','--json'];
test('fixture lifecycle requires exact approval, precondition, cleanup and absence observation',async t=>{
  const f=await fixture(t),p=await plan(f.root);assert.deepEqual(f.hits,[]);
  assert.equal((await invoke(f.root,args(p).filter(x=>x!=='--confirm-cleanup'))).code,4);
  assert.equal((await invoke(f.root,['plan','--config','create.json'])).code,2);
  assert.deepEqual(f.hits,[]);
  const result=await invoke(f.root,args(p));assert.equal(result.code,0,result.stderr);
  assert.equal(f.hits.length,5);assert.equal(f.present(),false);
  const report=JSON.parse(result.stdout);assert.equal(report.residue,'absence-observed');assert.ok(!result.stdout.includes('synthetic-65'));
  assert.deepEqual(report.steps.map(x=>x.outcome),Array(5).fill('PASS'));
});
test('failed precondition never mutates an existing resource',async t=>{
  const f=await fixture(t,{exists:true}),result=await invoke(f.root,args(await plan(f.root)));
  assert.equal(result.code,1,result.stderr);assert.deepEqual(f.hits,['GET /items/synthetic-65']);assert.equal(f.present(),true);
  assert.equal(JSON.parse(result.stdout).residue,'not-created-by-run');
});
test('failed creation response still triggers cleanup; cleanup failure exposes unknown residue',async t=>{
  const f=await fixture(t,{badCreate:true,badCleanup:true}),result=await invoke(f.root,args(await plan(f.root)));
  assert.equal(result.code,1,result.stderr);assert.equal(f.hits.length,5);assert.equal(f.present(),true);
  assert.equal(JSON.parse(result.stdout).residue,'unknown');assert.equal(JSON.parse(result.stdout).steps[1].outcome,'FAIL');
});
