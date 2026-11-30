import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { importOpenApiYaml } from '../packages/adapters/src/openapi-yaml.ts';
import { boundRequestPreview, editBoundRequestPreview, parameterizedChoices } from '../packages/adapters/src/request-preview.ts';
import { normalizeBindings, serializeRequestHeaders, serializeBoundTarget, safeRequestHeaderName } from '../packages/core/src/request-bindings.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { canonicalPlan } from '../packages/core/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const env=localEnvironment('http://127.0.0.1:8080');
const project='d'.repeat(32);
const param=(name,schema,extra={})=>({name,in:'header',schema,...extra});
const string={type:'string'};
const array={type:'array',items:{type:'integer'}};
const object={type:'object',properties:{id:{type:'integer'},mode:{type:'string'}},required:['id'],additionalProperties:false};
const doc=(parameters,dialect='3.1.0',path='/orders')=>({openapi:dialect,paths:{[path]:{get:{parameters,responses:{200:{content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}}}}}});
const parse=(parameters,dialect='3.1.0',path='/orders')=>importOpenApiJson(JSON.stringify(doc(parameters,dialect,path)),'api.json');
const b=(name,value,serialization)=>({in:'header',name,value,...(serialization?{serialization}:{})});
const preview=(inv,bindings,target=env)=>boundRequestPreview(inv,target,inv.operations[0].id,bindings);
const headers=(raw)=>Object.fromEntries(Object.entries(serializeRequestHeaders(raw)));
const params=[
  param('Accept-Language',string,{required:true}),
  param('X-Contractivo-Test-Ids',array),
  param('X-Contractivo-Test-Filter',object,{explode:true}),
  param('x-contractivo-test-mode',{type:'boolean'}),
];
const values=[b('ACCEPT-LANGUAGE','en-US'),b('X-Contractivo-Test-Ids','1,2','csv'),b('X-Contractivo-Test-Filter','mode:active,id:7','object-pairs'),b('x-contractivo-test-mode','true')];

test('both dialects admit only declared simple headers and serialize scalar, array and both object modes',()=>{
  for(const dialect of ['3.0.3','3.1.0']){
    const inv=parse(params,dialect);
    assert.deepEqual(inv.diagnostics,[]);assert.equal(parameterizedChoices(inv).length,1);
    const request=preview(inv,values);assert.equal(request.url,env.baseUrl+'/orders');
    assert.deepEqual(headers(request.bindings),{'accept-language':'en-US','x-contractivo-test-filter':'id=7,mode=active','x-contractivo-test-ids':'1,2','x-contractivo-test-mode':'true'});
    assert.ok(Object.isFrozen(serializeRequestHeaders(request.bindings)));
    const csv=parse([param('x-contractivo-test-filter',object)],dialect);
    assert.equal(headers(preview(csv,[b('x-contractivo-test-filter','mode:active,id:7','object-csv')]).bindings)['x-contractivo-test-filter'],'id,7,mode,active');
  }
});
test('header names are case-insensitive, canonical and deduplicated; path and query remain case-sensitive',()=>{
  const inv=parse(params);
  assert.deepEqual(preview(inv,values),preview(inv,[...values].reverse().map(v=>({...v,name:v.name.toLowerCase()}))));
  assert.equal(normalizeBindings([b('Accept-Language','en'),b('accept-language','es')]),undefined);
  assert.deepEqual(parameterizedChoices(parse([param('Accept-Language',string),param('accept-language',string)])),[]);
  const d=doc([param('accept-language',{type:'string',minLength:2})]);
  d.paths['/orders'].parameters=[param('Accept-Language',{type:'string',minLength:5})];
  const inherited=importOpenApiJson(JSON.stringify(d),'api.json');
  assert.equal(parameterizedChoices(inherited)[0].parameters.length,1);
  assert.equal(preview(inherited,[b('ACCEPT-LANGUAGE','en')]).bindings[0].name,'accept-language');
});
test('reserved and unknown headers and sensitive custom names stay non-executable',()=>{
  for(const name of ['Host','Content-Length','Transfer-Encoding','Connection','Accept-Encoding','Authorization','Cookie','Set-Cookie','Proxy-Authorization','Forwarded','X-Forwarded-For','X-HTTP-Method-Override','X-API-Key','X-Trace','X-Contractivo-Test-Token','X-Contractivo-Test-Secret','X-Contractivo-Test-Session','x-contractivo-test-1bad','x-contractivo-test-','x-contractivo-test-'+ 'a'.repeat(41)]){
    assert.equal(safeRequestHeaderName(name),false,name);
    assert.equal(normalizeBindings([b(name,'value')]),undefined,name);
    assert.deepEqual(parameterizedChoices(parse([param(name,string)])),[],name);
  }
  assert.equal(safeRequestHeaderName('X-Contractivo-Test-Region'),true);
  assert.equal(safeRequestHeaderName('x-contractivo-test-'+ 'a'.repeat(40)),true);
});
test('header count and byte budgets, wire delimiters and injection are checked before IO',()=>{
  for(const value of ['x\r\ny: z','x\n','x:y','x%0d%0a','a b','a/b','a,b','a=b','é','x'.repeat(129)]) assert.equal(normalizeBindings([b('accept-language',value)]),undefined,value);
  assert.equal(normalizeBindings([b('x-contractivo-test-ids',Array(3).fill('x'.repeat(128)).join(','),'csv')]),undefined);
  const five=Array.from({length:5},(_,i)=>b('x-contractivo-test-h'+i,'v'));
  assert.equal(normalizeBindings(five),undefined);
  assert.deepEqual(parameterizedChoices(parse(five.map(v=>param(v.name,string)))),[]);
  const large=Array.from({length:4},(_,i)=>b('x-contractivo-test-header'+i,'a'.repeat(120)+','+'b'.repeat(120),'csv'));
  assert.equal(normalizeBindings(large),undefined);
  for(const serialization of ['repeat','space','pipe','object-deep','object-form']) assert.equal(normalizeBindings([b('x-contractivo-test-ids','1,2',serialization)]),undefined);
  assert.equal(normalizeBindings([{...b('accept-language','en'),pathStyle:'matrix'}]),undefined);
});
test('required, optional, schema constraints and exact header modes are enforced',()=>{
  const inv=parse(params);
  assert.throws(()=>preview(inv,[]),/INVALID_REQUEST_BINDINGS/);
  assert.equal(preview(inv,[values[0]]).bindings.length,1);
  assert.throws(()=>preview(inv,[values[0],b('x-contractivo-test-mode','TRUE')]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview(inv,[values[0],b('x-contractivo-test-filter','id:7','object-csv')]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview(inv,[values[0],b('x-contractivo-test-unknown','v')]),/INVALID_REQUEST_BINDINGS/);
  const limited=parse([param('x-contractivo-test-n',{type:'integer',minimum:2,maximum:4},{required:true})]);
  assert.equal(preview(limited,[b('x-contractivo-test-n','3')]).bindings[0].value,'3');
  assert.throws(()=>preview(limited,[b('x-contractivo-test-n','1')]),/INVALID_REQUEST_BINDINGS/);
  for(const style of ['form','label','matrix','deepObject']) assert.deepEqual(parameterizedChoices(parse([param('accept-language',string,{style})])),[]);
  assert.deepEqual(parameterizedChoices(parse([param('accept-language',string,{allowReserved:true})])),[]);
});
test('YAML import preserves the same case and constraint semantics',()=>{
  const yaml='openapi: 3.1.0\npaths:\n  /orders:\n    get:\n      parameters:\n        - name: X-Contractivo-Test-N\n          in: header\n          required: true\n          schema:\n            type: integer\n            minimum: 2\n';
  const inv=importOpenApiYaml(yaml,'api.yaml');
  assert.equal(preview(inv,[b('X-Contractivo-Test-N','2')]).bindings[0].name,'x-contractivo-test-n');
  assert.throws(()=>preview(inv,[b('x-contractivo-test-n','1')]),/INVALID_REQUEST_BINDINGS/);
});
test('header edits preserve assertions and invalidate exact hash and consumed consent even with unchanged URL',()=>{
  const inv=parse(params);
  const request=Object.freeze({...preview(inv,values),statusExpectation:'200'});
  const now=Date.now();
  const plan=createExecutionPlan(project,inv,env,request,now);
  const edited=editBoundRequestPreview(inv,env,request,[b('accept-language','es-AR'),...values.slice(1)]);
  assert.equal(request.url,edited.url);assert.equal(edited.statusExpectation,'200');
  assert.notEqual(createExecutionPlan(project,inv,env,edited,now).sha256,plan.sha256);
  assert.ok(!isCurrentPlan(plan,project,inv,env,edited,now));
  const sessions=new ProjectSessions();sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inv;sessions.environment=env;sessions.preview=request;
  const draft=sessions.buildPlan(now);assert.ok(sessions.approve(draft,now));sessions.preview=edited;assert.equal(sessions.isApproved(now),false);
});
test('all three locales render header names only, never outbound values',()=>{
  const inv=parse([param('X-Contractivo-Test-Region',string)]);
  const request=preview(inv,[b('x-contractivo-test-region','private-header-canary-59-value')]);
  const plan=createExecutionPlan(project,inv,env,request,Date.now());
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale);const state={trusted:true,hasWorkspace:true,project:'fixture',inventory:inv,environment:env,preview:request,plan};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes(labels.requestHeaderTitle));assert.ok(html.includes(labels.bindingRedacted));
    assert.ok(html.includes('x-contractivo-test-region'));assert.ok(!html.includes('private-header-canary-59-value'));
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes('x-contractivo-test-region'));
  }
});
test('header-only and mixed path/query bindings do not contaminate the exact request target',()=>{
  const raw=[{in:'path',name:'id',value:'7'},{in:'query',name:'q',value:'blue'},...values];
  assert.equal(serializeBoundTarget('/orders/{id}',raw),'/orders/7?q=blue');
  assert.equal(serializeBoundTarget('/orders',values),'/orders');
  assert.equal(headers(raw)['accept-language'],'en-US');
});
test('real loopback sees only reviewed headers; rehashed unsafe, undeclared or constraint-invalid plans are blocked',async(t)=>{
  const hits=[];
  const server=createServer((req,res)=>{hits.push({url:req.url,headers:req.headers});res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const target=localEnvironment('http://127.0.0.1:'+server.address().port);
  const inv=parse([param('X-Contractivo-Test-Count',{type:'integer',minimum:2},{required:true}),param('Accept-Language',string)]);
  const request=preview(inv,[b('x-contractivo-test-count','3'),b('accept-language','en-US')],target);
  const plan=createExecutionPlan(project,inv,target,request,Date.now());
  assert.deepEqual(hits,[]);
  const observed=await executeDeclaredAssertions(inv,plan,new AbortController().signal);
  assert.equal(observed.assertion.verdict,'PASS');assert.equal(observed.schema.verdict,'PASS');
  assert.equal(hits[0].url,'/orders');assert.equal(hits[0].headers['x-contractivo-test-count'],'3');assert.equal(hits[0].headers['accept-language'],'en-US');
  assert.equal(hits[0].headers['accept-encoding'],'identity');assert.equal(hits[0].headers.connection,'close');
  assert.equal(hits[0].headers.authorization,undefined);assert.equal(hits[0].headers.cookie,undefined);
  assert.ok(!JSON.stringify(observed).includes('en-US'));
  const rehash=(bindings)=>{const p={...plan,request:{...plan.request,bindings}};return {...p,sha256:createHash('sha256').update(canonicalPlan(p)).digest('hex')};};
  const unsafe=rehash([...request.bindings,b('host','evil')]);
  assert.deepEqual(await executeLocalPlan(unsafe,new AbortController().signal),{outcome:'blocked'});
  const badConstraint=rehash(normalizeBindings([b('x-contractivo-test-count','1')]));
  const undeclared=rehash(normalizeBindings([...request.bindings,b('x-contractivo-test-other','v')]));
  const removed=rehash(normalizeBindings([b('accept-language','en-US')]));
  for(const forged of [badConstraint,undeclared,removed]) assert.equal((await executeDeclaredAssertions(inv,forged,new AbortController().signal)).observation.outcome,'blocked');
  const altered={...plan,request:{...plan.request,bindings:normalizeBindings([b('x-contractivo-test-count','4')])}};
  assert.deepEqual(await executeLocalPlan(altered,new AbortController().signal),{outcome:'blocked'});
  assert.equal(hits.length,1);
});
