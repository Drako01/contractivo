import { validateAdvancedEvidence,renderAdvancedEvidence,vinculivoEnvelope } from '../packages/adapters/src/advanced-evidence.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { runCli } from '../packages/cli/src/commands.ts';
async function invoke(root,args){let stdout='',stderr='';const code=await runCli(args,root,{stdout:s=>stdout+=s,stderr:s=>stderr+=s});return {code,stdout,stderr};}
async function setup(t,regressed=false){
  const root=await mkdtemp(join(tmpdir(),'contractivo-transition-'));t.after(()=>rm(root,{recursive:true,force:true}));
  let state=null;const hits=[];
  const server=createServer(async(req,res)=>{hits.push(req.method);let data='';for await(const part of req)data+=part;
    const json=(status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
    if(req.method==='POST'){state='draft';res.writeHead(201);res.end();}
    else if(req.method==='PATCH'){
      const body=JSON.parse(data);
      if(!body.state){if(regressed)state='broken';json(400,{code:'required'});}else{state=body.state;json(200,{state});}
    }else if(req.method==='DELETE'){state=null;res.writeHead(204);res.end();}
    else if(state===null){res.writeHead(404);res.end();}else json(200,{state});
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const response=(description,schema)=>({description,...(schema?{content:{'application/json':{schema}}}:{})});
  const stateSchema={type:'object',required:['state'],properties:{state:{type:'string'}},additionalProperties:false};
  const body={required:true,content:{'application/json':{schema:stateSchema}}};
  const errorSchema={type:'object',required:['code'],properties:{code:{type:'string'}}};
  const parameters=[{in:'path',name:'id',required:true,schema:{type:'string'}}];
  const api={openapi:'3.1.0',paths:{'/items':{post:{'x-contractivo-disposable':true,requestBody:body,responses:{201:response('created')}}},
    '/items/{id}':{get:{parameters,responses:{200:response('ok',stateSchema),404:response('missing')}},
      patch:{parameters,'x-contractivo-disposable':true,'x-contractivo-negative-test':true,requestBody:body,responses:{200:response('ok',stateSchema),400:response('invalid',errorSchema)}},
      delete:{parameters,'x-contractivo-disposable':true,responses:{204:response('removed')}}}}};
  await writeFile(join(root,'api.json'),JSON.stringify(api));
  const common={schemaVersion:1,contract:'api.json',baseUrl,path:'/items/{id}',bindings:[{in:'path',name:'id',value:'synthetic-item'}]};
  const read=(status,operand)=>({...common,method:'GET',statusExpectation:status,...(operand?{pointerExpectations:[{pointer:'/state',operator:'equals',operand:JSON.stringify(operand)}]}:{})});
  const update={...common,schemaVersion:2,disposable:true,method:'PATCH',statusExpectation:'200',jsonBody:'{"state":"active"}'};
  const configs={precondition:read('404'),create:{schemaVersion:2,disposable:true,contract:'api.json',baseUrl,path:'/items',method:'POST',statusExpectation:'201',jsonBody:'{"state":"draft"}'},
    verify:read('200','draft'),update,verifyUpdated:read('200','active'),reject:{...update,schemaVersion:3,negative:true,statusExpectation:'400',jsonBody:'{}',pointerExpectations:[{pointer:'/code',operator:'equals',operand:'"required"'}]},
    cleanup:{...common,schemaVersion:2,disposable:true,method:'DELETE',statusExpectation:'204'},absence:read('404')};
  for(const [phase,config] of Object.entries(configs))await writeFile(join(root,phase+'.json'),JSON.stringify(config));
  await writeFile(join(root,'fixture.json'),JSON.stringify({schemaVersion:3,disposable:true,...Object.fromEntries(Object.keys(configs).map(key=>[key,key+'.json']))}));
  return {root,hits,state:()=>state};
}
const planArgs=['fixture-plan','--config','fixture.json'];
const args=p=>['fixture-run','--config','fixture.json','--created-at',String(p.createdAt),'--approve',p.planSha256,'--allow-network','--allow-mutation','--confirm-cleanup','--confirm-transition','--json'];
test('generated negative candidate is deterministic and transitions require independent unchanged-state proof',async t=>{
  const f=await setup(t);
  const generate=['generate-negative','--config','update.json','--seed','42','--limit','8'];
  const first=await invoke(f.root,generate),second=await invoke(f.root,generate);
  assert.equal(first.code,0,first.stderr);assert.equal(first.stdout,second.stdout);assert.equal(JSON.parse(first.stdout).cases[0].config.jsonBody,'{}');
  assert.deepEqual(f.hits,[]);const review=await invoke(f.root,planArgs);assert.equal(review.code,0,review.stderr);
  const p=JSON.parse(review.stdout);assert.equal(p.requestCount,9);
  assert.equal((await invoke(f.root,args(p).filter(x=>x!=='--confirm-transition'))).code,4);
  const result=await invoke(f.root,args(p));assert.equal(result.code,0,result.stderr||result.stdout);assert.equal(validateAdvancedEvidence(JSON.parse(result.stdout)).exitCode,0);assert.equal(f.hits.length,9);assert.equal(f.state(),null);
  assert.ok(!result.stdout.includes('synthetic-item'));
});
test('a 400 response is not enough when rejected mutation changes state',async t=>{
  const f=await setup(t,true),review=await invoke(f.root,planArgs);assert.equal(review.code,0,review.stderr);
  const r=await invoke(f.root,args(JSON.parse(review.stdout)));assert.equal(r.code,1,r.stderr||r.stdout);
  assert.equal(JSON.parse(r.stdout).steps.find(x=>x.phase==='verifyUnchanged').outcome,'FAIL');assert.equal(f.state(),null);
});
