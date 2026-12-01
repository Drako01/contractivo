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
  const root=await mkdtemp(join(tmpdir(),'contractivo-pages-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const hits=[];const server=createServer((req,res)=>{hits.push(req.url);const cursor=new URL(req.url,'http://localhost').searchParams.get('cursor');
    const items=(cursor?['c']:['a','b']).map(id=>({id:'fixture-'+id,kind:'active'}));
    if(regressed&&!cursor)items[1].id=items[0].id;
    res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({items,next:cursor?null:'fixture-cursor'}));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const baseUrl='http://127.0.0.1:'+server.address().port;
  const parameters=[['limit','integer',true],['cursor','string',false],['kind','string',true]].map(([name,type,required])=>({in:'query',name,required,schema:{type}}));
  const contract={openapi:'3.1.0',paths:{'/items':{get:{parameters,responses:{200:{description:'page',content:{'application/json':{schema:{type:'object'}}}}}}}}};
  await writeFile(join(root,'api.json'),JSON.stringify(contract));
  const bindings=[{in:'query',name:'limit',value:'2'},{in:'query',name:'kind',value:'active'}];
  const config={schemaVersion:1,contract:'api.json',baseUrl,method:'GET',path:'/items',statusExpectation:'200'};
  await writeFile(join(root,'one.json'),JSON.stringify({...config,bindings}));
  await writeFile(join(root,'two.json'),JSON.stringify({...config,bindings:[...bindings,{in:'query',name:'cursor',value:'fixture-cursor'}]}));
  const descriptor={schemaVersion:1,items:'/items',id:'/id',next:'/next',cursorParam:'cursor',limitParam:'limit',limit:2,filter:{pointer:'/kind',param:'kind',value:'active'},pages:[{config:'one.json',expectedIds:['fixture-a','fixture-b'],expectedNext:'fixture-cursor'},{config:'two.json',expectedIds:['fixture-c'],expectedNext:null}]};
  await writeFile(join(root,'pages.json'),JSON.stringify(descriptor));return {root,hits,descriptor};
}
async function plan(root){const result=await invoke(root,['pagination-plan','--config','pages.json']);assert.equal(result.code,0,result.stderr);return JSON.parse(result.stdout);}
const args=p=>['pagination-run','--config','pages.json','--created-at',String(p.createdAt),'--approve',p.planSha256,'--allow-network','--json'];
test('pagination proves exact ordered filtered pages, reviewed cursors and terminal page without retaining values',async t=>{
  const f=await setup(t),p=await plan(f.root);assert.deepEqual(f.hits,[]);
  assert.equal((await invoke(f.root,args(p).filter(x=>x!=='--allow-network'))).code,4);
  const r=await invoke(f.root,args(p));assert.equal(r.code,0,r.stderr||r.stdout);assert.equal(validateAdvancedEvidence(JSON.parse(r.stdout)).exitCode,0);assert.equal(f.hits.length,2);
  assert.equal(JSON.parse(r.stdout).expectedCount,3);assert.ok(!r.stdout.includes('fixture-cursor'));assert.ok(!r.stdout.includes('fixture-a'));
});
test('duplicate IDs and changed cursors fail closed; failed page blocks consumers',async t=>{
  const f=await setup(t,true),p=await plan(f.root),r=await invoke(f.root,args(p));
  assert.equal(r.code,1,r.stderr||r.stdout);assert.equal(f.hits.length,1);
  assert.deepEqual(JSON.parse(r.stdout).pages.map(x=>x.outcome),['FAIL','BLOCKED']);
  f.descriptor.pages[1].expectedIds=['fixture-a'];await writeFile(join(f.root,'pages.json'),JSON.stringify(f.descriptor));
  assert.equal((await invoke(f.root,['pagination-plan','--config','pages.json'])).code,2);
});
