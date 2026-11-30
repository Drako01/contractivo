import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { runCli } from '../packages/cli/src/commands.ts';
import { parseCliConfig, prepareCliConfig, workspaceRelative } from '../packages/cli/src/config.ts';
import { parseEvidence } from '../packages/adapters/src/evidence-validation.ts';

const canary='private-cli-synthetic-63';
const contract={openapi:'3.1.0',paths:{'/orders/{id}':{get:{
  parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}},{in:'query',name:'q',required:true,schema:{type:'string'}}],
  responses:{200:{description:'synthetic',content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}},
}},'/plain':{get:{responses:{204:{description:'empty'}}}},'/head':{head:{responses:{200:{description:'head'}}}}}};
const config=(baseUrl='http://127.0.0.1:8080')=>({schemaVersion:1,contract:'api.json',baseUrl,method:'GET',path:'/orders/{id}',
  bindings:[{in:'path',name:'id',value:'synthetic-1'},{in:'query',name:'q',value:canary}],
  statusExpectation:'200',pointerExpectations:[{pointer:'/ok',operator:'equals',operand:'true'}]});
async function fixture(t,baseUrl){
  const root=await mkdtemp(join(tmpdir(),'contractivo-cli-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'api.json'),JSON.stringify(contract));await writeFile(join(root,'config.json'),JSON.stringify(config(baseUrl)));
  return root;
}
async function invoke(root,args,now=Date.now,signal){
  let stdout='',stderr='';const code=await runCli(args,root,{stdout:text=>stdout+=text,stderr:text=>stderr+=text},signal,now);
  return {code,stdout,stderr};
}
const runArgs=(receipt)=>['run','--config','config.json','--created-at',String(receipt.createdAt),'--approve',receipt.planSha256,'--allow-network','--json'];
test('CLI config accepts only explicit bounded canonical local request metadata',()=>{
  assert.equal(parseCliConfig(JSON.stringify(config())).method,'GET');
  for(const change of [{schemaVersion:2},{contract:'../outside.json'},{contract:'/tmp/api.json'},{baseUrl:'http://localhost:8080'},{baseUrl:'https://example.com:443'},{method:'POST'},{jsonBody:'{}'},{authorization:'secret'},{bindings:[{in:'header',name:'Authorization',value:'secret'}]},{pointerExpectations:[{pointer:'/ok',operator:'equals',operand:'true'},{pointer:'/ok',operator:'equals',operand:'true'}]},{statusExpectation:'999'},{bodyExpectation:'maybe'}]){
    assert.throws(()=>parseCliConfig(JSON.stringify({...config(),...change})),/INVALID_CLI_CONFIG/,JSON.stringify(change));
  }
  for(const name of ['../x','/x','C:/x','a\\b','a//b','a/./b','a/../b','a/b.','a/b '])assert.equal(workspaceRelative(name),false,name);
  assert.equal(workspaceRelative('nested/api.json'),true);
  assert.throws(()=>parseCliConfig(JSON.stringify(config()).replace('"schemaVersion":1','"schemaVersion":1,"schemaVersion":1')),/INVALID_CLI_CONFIG/);
});
test('offline validate and plan are redacted, deterministic for exact bytes and reject incomplete contracts',async(t)=>{
  const root=await fixture(t),now=Date.now();
  const validate=await invoke(root,['validate','--config','config.json'],()=>now);assert.equal(validate.code,0);assert.equal(JSON.parse(validate.stdout).valid,true);
  const planned=await invoke(root,['plan','--config','config.json'],()=>now);assert.equal(planned.code,0);
  const receipt=JSON.parse(planned.stdout);assert.equal(receipt.requestCount,1);assert.equal(receipt.bindingCount,2);assert.equal(receipt.expiresAt-now,300000);
  for(const raw of [canary,'synthetic-1','127.0.0.1','/orders','/ok'])assert.ok(!planned.stdout.includes(raw),raw);
  assert.equal((await invoke(root,['plan','--config','config.json'],()=>now)).stdout,planned.stdout);
  await writeFile(join(root,'config.json'),JSON.stringify(config(),null,2));const changed=JSON.parse((await invoke(root,['plan','--config','config.json'],()=>now)).stdout);
  assert.notEqual(receipt.planSha256,changed.planSha256);
  await writeFile(join(root,'api.json'),JSON.stringify({openapi:'3.1.0',paths:{'/orders/{id}':{$ref:'https://example.com/external'}}}));
  assert.equal((await invoke(root,['validate','--config','config.json'])).code,2);
});
test('CLI executes exactly one authorized request, exports validated reports and returns strict gate status',async(t)=>{
  let hits=[],good=true;
  const server=createServer((req,res)=>{hits.push(req.url);res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:good,private:canary}));});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port,root=await fixture(t,origin);
  const receipt=JSON.parse((await invoke(root,['plan','--config','config.json'])).stdout);
  assert.deepEqual(hits,[]);
  const run=await invoke(root,runArgs(receipt));assert.equal(run.code,0,run.stderr);
  const report=parseEvidence(run.stdout);assert.equal(report.verdict,'PASS');
  assert.equal(hits.length,1);assert.equal(hits[0],'/orders/synthetic-1?q='+canary);assert.ok(!run.stdout.includes(canary));
  await writeFile(join(root,'report.json'),run.stdout);
  for(const format of ['json','markdown','junit']){
    const output=await invoke(root,['report','--input','report.json','--format',format]);assert.equal(output.code,0);assert.ok(output.stdout.includes(report.digest));assert.ok(!output.stdout.includes(canary));
  }
  assert.equal((await invoke(root,['gate','--input','report.json'])).code,4);
  assert.equal((await invoke(root,['gate','--input','report.json','--trust-report'])).code,0);
  good=false;const next=JSON.parse((await invoke(root,['plan','--config','config.json'])).stdout);
  const failed=await invoke(root,runArgs(next));assert.equal(failed.code,1,failed.stderr);assert.equal(parseEvidence(failed.stdout).verdict,'FAIL');assert.equal(hits.length,2);
  await writeFile(join(root,'failed.json'),failed.stdout);
  assert.equal((await invoke(root,['gate','--input','failed.json','--trust-report'])).code,1);
});
test('missing opt-in, altered hash/config/contract, expiry and cancellation block before network',async(t)=>{
  let hits=0;const server=createServer((_req,res)=>{hits++;res.writeHead(200);res.end();});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port,root=await fixture(t,origin),now=Date.now();
  const receipt=JSON.parse((await invoke(root,['plan','--config','config.json'],()=>now)).stdout);
  for(const args of [runArgs(receipt).filter(x=>x!=='--allow-network'),runArgs({...receipt,planSha256:'0'.repeat(64)}),runArgs(receipt).concat('--approve','0'.repeat(64))]){
    assert.notEqual((await invoke(root,args,()=>now)).code,0);
  }
  assert.equal((await invoke(root,runArgs(receipt),()=>now+300000)).code,4);
  const controller=new AbortController();controller.abort();
  assert.equal((await invoke(root,runArgs(receipt),()=>now,controller.signal)).code,130);
  await writeFile(join(root,'config.json'),JSON.stringify(config(origin),null,2));assert.equal((await invoke(root,runArgs(receipt),()=>now)).code,4);
  await writeFile(join(root,'config.json'),JSON.stringify(config(origin)));await writeFile(join(root,'api.json'),JSON.stringify(contract,null,2));
  assert.equal((await invoke(root,runArgs(receipt),()=>now)).code,4);assert.equal(hits,0);
});
test('CLI rejects unknown or duplicate args, unsafe file selections, malformed reports, and never prints raw errors',async(t)=>{
  const root=await fixture(t);
  for(const args of [['unknown'],['validate','--config','config.json','--config','config.json'],['plan','--config','../outside.json'],['report','--input','report.json','--format','html'],['report','--input','report.json','--format','json','--allow-network']]){
    const result=await invoke(root,args);assert.equal(result.code,2);assert.equal(result.stdout,'');
  }
  await writeFile(join(root,'report.json'),JSON.stringify({secret:canary}));
  const invalid=await invoke(root,['gate','--input','report.json','--trust-report']);assert.equal(invalid.code,2);assert.ok(!invalid.stderr.includes(canary));
  if(process.platform!=='win32'){
    await symlink(join(root,'config.json'),join(root,'alias.json'));
    assert.equal((await invoke(root,['validate','--config','alias.json'])).code,2);
  }
});
test('real CLI entrypoint emits help and stable failure exit codes',async()=>{
  const exec=promisify(execFile),entry=fileURLToPath(new URL('../packages/cli/src/main.ts',import.meta.url));
  const help=await exec(process.execPath,['--experimental-strip-types',entry,'--help']);
  assert.ok(help.stdout.includes('validate --config'));assert.ok(help.stdout.includes('gate --input'));
  await assert.rejects(exec(process.execPath,['--experimental-strip-types',entry,'run','--config','missing.json']),error=>error.code===4&&error.stderr.includes('EXPLICIT_PLAN_APPROVAL_REQUIRED'));
  await assert.rejects(exec(process.execPath,['--experimental-strip-types',entry,'nope']),error=>error.code===2);
});
