import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { importOpenApiYaml } from '../packages/adapters/src/openapi-yaml.ts';
import { boundRequestPreview, editBoundRequestPreview, parameterizedChoices, availableRequestPreviews, validDeclaredJsonBody } from '../packages/adapters/src/request-preview.ts';
import { validSyntheticJsonBody } from '../packages/core/src/request-json-body.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { canonicalPlan } from '../packages/core/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';

const env=localEnvironment('http://127.0.0.1:8080'), project='e'.repeat(32);
const schema={type:'object',additionalProperties:false,required:['amount','name'],properties:{amount:{type:'number',minimum:1,maximum:3},name:{type:'string',minLength:2,maxLength:40}}};
const body=(s=schema)=>({required:true,content:{'application/json':{schema:s}}});
const op=(extra={})=>({'x-contractivo-disposable':true,requestBody:body(),responses:{201:{content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}},...extra});
const doc=(operation=op(),method='post',dialect='3.1.0',path='/orders')=>({openapi:dialect,paths:{[path]:{[method]:operation}}});
const parse=(operation=op(),method='post',dialect='3.1.0',path='/orders')=>importOpenApiJson(JSON.stringify(doc(operation,method,dialect,path)),'api.json');
const preview=(inv,json,bindings=[],target=env)=>boundRequestPreview(inv,target,inv.operations[0].id,bindings,json);
const good='{"amount":1.000000000000000001,"name":"café"}';
test('only explicitly opted-in POST with a required closed JSON schema is eligible in both dialects',()=>{
  for(const dialect of ['3.0.3','3.1.0']){
    const inv=parse(op(),'post',dialect);
    assert.equal(availableRequestPreviews(inv,env).length,0);
    const choice=parameterizedChoices(inv)[0];assert.ok(choice.jsonBodyRule);
    assert.ok(Object.isFrozen(choice.jsonBodyRule));assert.equal(validDeclaredJsonBody(choice,good),true);
    const r=preview(inv,good);assert.equal(r.method,'POST');assert.equal(r.url,env.baseUrl+'/orders');assert.equal(r.jsonBody,good);
    assert.deepEqual(r.bindings,[]);assert.ok(Object.isFrozen(r));
  }
  for(const method of ['get','head','put','patch','delete','options','trace']) assert.deepEqual(parameterizedChoices(parse(op(),method)),[],method);
});
test('unmarked, optional, open, unsupported, secured or ambiguous bodies cannot execute',()=>{
  for(const extra of [
    {'x-contractivo-disposable':false},{'x-contractivo-disposable':'true'},
    {requestBody:{...body(),required:false}},{requestBody:{content:body().content}},
    {requestBody:body({type:'object',additionalProperties:true})},{requestBody:body({type:'array',items:{type:'string'}})},
    {requestBody:body({...schema,properties:{name:{type:'string',pattern:'x'}}})},
    {requestBody:{required:true,content:{'text/plain':{schema}}}},
    {requestBody:{required:true,content:{'application/json':{schema},'application/xml':{schema}}}},
    {requestBody:{required:true,content:{'application/json':{schema,encoding:{}}}}},
    {security:[{apiKey:[]}]},
  ]) assert.deepEqual(parameterizedChoices(parse(op(extra))),[]);
});
test('exact text and constraints are checked without binary rounding or implicit defaults',()=>{
  const inv=parse();
  for(const value of ['{"amount":0.999999999999999999,"name":"ok"}','{"amount":3.000000000000000001,"name":"ok"}','{"amount":2,"name":"x"}','{"amount":"2","name":"ok"}','{"amount":2}','{"amount":2,"name":"ok","extra":1}','{}',undefined,'']) assert.throws(()=>preview(inv,value),/INVALID_REQUEST_JSON_BODY/);
  assert.equal(preview(inv,good).jsonBody,good);
  assert.equal(preview(inv,'{"name":"ok", "amount":2.00}').jsonBody,'{"name":"ok", "amount":2.00}');
});
test('bounded parser rejects duplicates, sensitive keys, unsafe strings, deep shapes and invalid UTF-8 surrogates',()=>{
  for(const raw of ['[]','true','null','1','{"x":1,"x":2}','{"x":1,"\\u0078":2}','{"constructor":1}','{"x":{"prototype":1}}','{"x":{"__proto__":1}}','{"password":"v"}','{"x":{"api_key":"v"}}','{"x":"\\u0000"}','{"x":"\\ud800"}','{"x":"\\n"}','{"x":1e9999}','{"x":'+Array(10).fill('[').join('')+'1'+Array(10).fill(']').join('')+'}','{"x":['+Array(17).fill('1').join(',')+']}','{"x":"'+ 'a'.repeat(513)+'"}',' {"x":1}','{"x":1}\n','{"x":"'+ 'é'.repeat(2100)+'"}']) assert.equal(validSyntheticJsonBody(raw),false,raw.slice(0,80));
  assert.equal(validSyntheticJsonBody('{"x":{"a":[1,true,null,"café"]}}'),true);
});
test('YAML body declaration and local requestBody component reference use the same gate',()=>{
  const yaml='openapi: 3.1.0\npaths:\n  /orders:\n    post:\n      x-contractivo-disposable: true\n      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n              type: object\n              additionalProperties: false\n              required: [amount]\n              properties:\n                amount:\n                  type: integer\n                  minimum: 1\n';
  const inv=importOpenApiYaml(yaml,'api.yaml');
  assert.equal(preview(inv,'{"amount":1}').method,'POST');
  assert.throws(()=>preview(inv,'{"amount":0}'),/INVALID_REQUEST_JSON_BODY/);
  const d={...doc(op({requestBody:{$ref:'#/components/requestBodies/Synthetic'}})),components:{requestBodies:{Synthetic:body()}}};
  assert.equal(preview(importOpenApiJson(JSON.stringify(d),'api.json'),good).jsonBody,good);
});
test('mixed path/query/header constraints and JSON body validate together',()=>{
  const inv=parse(op({parameters:[{in:'path',name:'id',required:true,schema:{type:'integer'}},{in:'query',name:'mode',schema:{type:'string',enum:['test']}},{in:'header',name:'Accept-Language',schema:{type:'string'}}]}),'post','3.1.0','/orders/{id}');
  const bindings=[{in:'path',name:'id',value:'7'},{in:'query',name:'mode',value:'test'},{in:'header',name:'accept-language',value:'es-AR'}];
  assert.equal(preview(inv,good,bindings).url,env.baseUrl+'/orders/7?mode=test');
  assert.throws(()=>preview(inv,good,bindings.slice(1)),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview(inv,good,[bindings[0],{...bindings[1],value:'prod'}]),/INVALID_REQUEST_BINDINGS/);
});
test('JSON text is hash-bound and editing revokes consent even with unchanged URL',()=>{
  const inv=parse();const r={...preview(inv,good),statusExpectation:'201'};
  const now=Date.now(), plan=createExecutionPlan(project,inv,env,r,now);
  const edited=editBoundRequestPreview(inv,env,r,[],'{"amount":2,"name":"ok"}');
  assert.equal(edited.url,r.url);assert.equal(edited.statusExpectation,'201');assert.notEqual(createExecutionPlan(project,inv,env,edited,now).sha256,plan.sha256);
  assert.ok(!isCurrentPlan(plan,project,inv,env,edited,now));
  const sessions=new ProjectSessions();sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inv;sessions.environment=env;sessions.preview=r;
  const draft=sessions.buildPlan(now);assert.ok(sessions.approve(draft,now));sessions.preview=edited;assert.equal(sessions.isApproved(now),false);
  assert.throws(()=>editBoundRequestPreview(inv,env,r,[],'{}'),/INVALID_REQUEST_JSON_BODY/);
  const get=parse({parameters:[{in:'query',name:'q',schema:{type:'string'}}]},'get');
  assert.throws(()=>preview(get,good,[]),/INVALID_REQUEST_JSON_BODY/);
});
test('all locales render JSON byte metadata without exposing entered values',()=>{
  const inv=parse(), r=preview(inv,'{"amount":2,"name":"private-json-canary-60"}');
  const plan=createExecutionPlan(project,inv,env,r,Date.now());
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale), state={trusted:true,hasWorkspace:true,project:'fixture',inventory:inv,environment:env,preview:r,plan};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes(labels.requestJsonRedacted));assert.ok(html.includes(String(Buffer.byteLength(r.jsonBody))+' B'));
    assert.ok(!html.includes('private-json-canary-60'));assert.ok(labels.mutationApprovalWarning&&labels.mutationRunWarning);
  }
});
test('real disposable loopback receives exact UTF-8 body and rejects forged plans before IO',async(t)=>{
  const hits=[];
  const server=createServer((req,res)=>{const chunks=[];req.on('data',chunk=>chunks.push(chunk));req.on('end',()=>{hits.push({method:req.method,url:req.url,headers:req.headers,body:Buffer.concat(chunks).toString('utf8')});res.writeHead(201,{'content-type':'application/json'});res.end('{"ok":true}');});});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const target=localEnvironment('http://127.0.0.1:'+server.address().port), inv=parse();
  const request=preview(inv,good,[],target), plan=createExecutionPlan(project,inv,target,request,Date.now());
  assert.deepEqual(hits,[]);
  assert.deepEqual(await executeLocalPlan(plan,new AbortController().signal),{outcome:'blocked'});
  const result=await executeDeclaredAssertions(inv,plan,new AbortController().signal);
  assert.equal(result.assertion.verdict,'PASS');assert.equal(result.schema.verdict,'PASS');assert.equal(hits.length,1);
  assert.equal(hits[0].method,'POST');assert.equal(hits[0].url,'/orders');assert.equal(hits[0].body,good);
  assert.equal(hits[0].headers['content-type'],'application/json');assert.equal(hits[0].headers['content-length'],String(Buffer.byteLength(good)));
  assert.ok(!JSON.stringify(result).includes('café'));
  const rehash=(r)=>{const p={...plan,request:r};return {...p,sha256:createHash('sha256').update(canonicalPlan(p)).digest('hex')};};
  for(const r of [{...request,jsonBody:'{}'},{...request,jsonBody:undefined},{...request,jsonBody:'{"password":"x"}'},{...request,method:'PUT'},{...request,url:request.url+'/other'}]){
    assert.equal((await executeDeclaredAssertions(inv,rehash(r),new AbortController().signal)).observation.outcome,'blocked');
  }
  assert.deepEqual(await executeLocalPlan({...plan,request:{...request,jsonBody:'{"amount":2,"name":"ok"}'}},new AbortController().signal,undefined,undefined,inv),{outcome:'blocked'});
  const cancelled=new AbortController();cancelled.abort();assert.equal((await executeDeclaredAssertions(inv,plan,cancelled.signal)).observation.outcome,'cancelled');
  assert.equal(hits.length,1);
});
