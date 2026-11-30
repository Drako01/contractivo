import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { availableRequestPreviews, boundRequestPreview, parameterizedChoices } from '../packages/adapters/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { normalizeBindings, serializeBoundTarget, validBindingValue } from '../packages/core/src/request-bindings.ts';
import { canonicalPlan } from '../packages/core/src/execution-plan.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const environment = localEnvironment('http://127.0.0.1:8080');
const param = (name, location, type, extra = {}) => ({ name, in: location, required: location === 'path', schema: { type }, ...extra });
const parse = (path, operation, dialect = '3.1.0') => importOpenApiJson(JSON.stringify({ openapi: dialect, paths: { [path]: { get: operation } } }), 'api.json');
const inventory = parse('/orders/{id}', { parameters: [
  param('id','path','string'), param('page','query','integer'), param('active','query','boolean'),
], responses: { 200: { content: { 'application/json': { schema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } } } } } } });
const id = inventory.operations[0].id;
const path = { in: 'path', name: 'id', value: 'synthetic-1' };
const page = { in: 'query', name: 'page', value: '2' };
const active = { in: 'query', name: 'active', value: 'true' };
const preview = (bindings, target = environment) => boundRequestPreview(inventory, target, id, bindings);
const project = 'c'.repeat(32);

test('both dialects retain only safe scalar serialization metadata with inheritance and defaults', () => {
  for (const dialect of ['3.0.3','3.1.0']) {
    const report = importOpenApiJson(JSON.stringify({ openapi: dialect, paths: { '/orders/{id}': {
      parameters: [param('id','path','string'), param('q','query','string')],
      get: { parameters: [param('q','query','boolean',{ style:'form', explode:false, example:'hidden-example' })] },
    } } }), 'api.json');
    assert.equal(parameterizedChoices(report).length, 1);
    assert.deepEqual(report.parameters[report.operations[0].id].map(p => p.scalarType), ['string','boolean']);
    assert.ok(!JSON.stringify(report).includes('hidden-example'));
    assert.ok(Object.isFrozen(parameterizedChoices(report)));
  }
});

test('path simple and query form scalar serialization is deterministic and optional values may be omitted', () => {
  const first = preview([page, path, active]);
  const second = preview([active, path, page]);
  assert.equal(first.url, environment.baseUrl + '/orders/synthetic-1?active=true&page=2');
  assert.deepEqual(first, second);
  assert.equal(preview([path]).url, environment.baseUrl + '/orders/synthetic-1');
  assert.ok(Object.isFrozen(first.bindings) && first.bindings.every(Object.isFrozen));
  assert.deepEqual(availableRequestPreviews(inventory, environment), []);
  assert.equal(serializeBoundTarget('/{id}/orders/{id}', [path]), '/synthetic-1/orders/synthetic-1');
  const optional = parse('/orders', { parameters: [param('page','query','integer')] });
  assert.equal(boundRequestPreview(optional, environment, optional.operations[0].id, []).url, environment.baseUrl + '/orders');
});

test('invalid types, missing or unknown bindings, duplicate keys and unsafe input are rejected', () => {
  for (const bindings of [[], [path,path], [path,{...page,value:'2.0'}], [path,{...page,value:'9007199254740993'}], [path,{...active,value:'TRUE'}], [path,{...page,name:'other'}], [path,{...page,in:'header'}], [{...path,value:'..'}], [{...path,value:'x%2Fy'}], [{...path,value:'a/b'}], [{...path,value:'a?b'}], [{...path,value:'a\n'}], [{...path,value:'x'.repeat(129)}]]) {
    assert.throws(() => preview(bindings), /INVALID_REQUEST_BINDINGS/);
  }
  assert.equal(normalizeBindings(Array.from({length:13},(_,i)=>({...page,name:'q'+i}))), undefined);
  assert.equal(validBindingValue('integer','-2'), true);
  assert.equal(validBindingValue('integer','-0'), false);
});

test('unsupported serialization or potentially credential-bearing parameters cannot become executable', () => {
  for (const parameter of [
    param('q','query','string',{style:'deepObject'}), param('q','query','string',{allowReserved:true}),
    param('q','query','string',{allowEmptyValue:true}), param('q','query','array'),
    param('q','query','string',{schema:{type:'string',pattern:'x'}}), param('q','header','string'),
    param('q','cookie','string'), param('api_key','query','string'), param('q','query','string',{'x-sensitive':true}),
    param('q','query','string',{content:{'application/json':{}}}),
  ]) assert.deepEqual(parameterizedChoices(parse('/orders',{parameters:[parameter]})), []);
  assert.deepEqual(parameterizedChoices(parse('/orders/{id}.json',{parameters:[param('id','path','string')]})), []);
  assert.deepEqual(parameterizedChoices(parse('/orders',{parameters:[param('q','query','string')],requestBody:{content:{'application/json':{}}}})), []);
});

test('plan binds exact values and scope; changing a binding invalidates consent', () => {
  const first = preview([path,page]), second = preview([path,{...page,value:'3'}]);
  const now = Date.now();
  const plan = createExecutionPlan(project, inventory, environment, first, now);
  assert.notEqual(plan.sha256, createExecutionPlan(project,inventory,environment,second,now).sha256);
  assert.ok(isCurrentPlan(plan,project,inventory,environment,first,now));
  assert.ok(!isCurrentPlan(plan,project,inventory,environment,second,now));
  assert.throws(() => createExecutionPlan(project,inventory,environment,{...first,url:second.url},now), /STALE_REQUEST_PREVIEW/);
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'],true); sessions.select('one'); sessions.inventory=inventory; sessions.environment=environment;
  sessions.preview=first;
  const draft=sessions.buildPlan(now); assert.ok(sessions.approve(draft,now));
  sessions.preview=second; assert.equal(sessions.isApproved(now),false);
});

test('central panel hides binding values in all locales and restricted mode', () => {
  const request = preview([{...path,value:'private-canary'},page]);
  const plan = createExecutionPlan(project,inventory,environment,request,Date.now());
  for (const locale of ['en','es-AR','pt-BR']) {
    const labels=labelsFor(locale);
    const state={trusted:true,hasWorkspace:true,project:'fixture',inventory,environment,preview:request,plan};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes(labels.bindingRedacted));
    assert.ok(!html.includes('private-canary'));
    assert.ok(!html.includes(request.url));
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes(labels.bindingRedacted));
  }
});

test('real loopback receives exact reviewed path and query and checks response schema', async (t) => {
  const hits=[];
  const server=createServer((req,res)=>{
    hits.push(req.url);
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({ok:true}));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const target=localEnvironment('http://127.0.0.1:'+server.address().port);
  const request=preview([path,page,active],target);
  const plan=createExecutionPlan(project,inventory,target,request,Date.now());
  assert.deepEqual(hits,[]);
  const result=await executeDeclaredAssertions(inventory,plan,new AbortController().signal);
  assert.deepEqual(hits,['/orders/synthetic-1?active=true&page=2']);
  assert.equal(result.assertion.verdict,'PASS');
  assert.equal(result.schema.verdict,'PASS');
  assert.ok(!JSON.stringify(result).includes('synthetic-1'));
  const rehash=(candidate)=>({...candidate,sha256:createHash('sha256').update(canonicalPlan(candidate)).digest('hex')});
  for(const url of [target.baseUrl+'/orders/synthetic-1?active=false&page=2',target.baseUrl+'/orders/synthetic-1?active=true&page=2&other=x',target.baseUrl+'/orders/%2e%2e?active=true&page=2']){
    const bad=rehash({...plan,request:{...plan.request,url}});
    assert.deepEqual(await executeLocalPlan(bad,new AbortController().signal),{outcome:'blocked'});
  }
  const { bindings: _bindings, ...stripped } = plan.request;
  const strippedPlan = rehash({...plan,request:{...stripped,url:target.baseUrl+'/orders/synthetic-1'}});
  assert.deepEqual(await executeLocalPlan(strippedPlan,new AbortController().signal),{outcome:'blocked'});
  assert.equal(hits.length,1);
});
