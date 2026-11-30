import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { boundRequestPreview, editBoundRequestPreview, parameterizedChoices, availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { arrayBindingValues, normalizeBindings, serializeBoundTarget, validBindingValue } from '../packages/core/src/request-bindings.ts';
import { canonicalPlan } from '../packages/core/src/execution-plan.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';

const env = localEnvironment('http://127.0.0.1:8080');
const project = 'c'.repeat(32);
const arr = (name, location, type, extra = {}) => ({
  name, in: location, required: location === 'path', schema: { type: 'array', items: { type } }, ...extra,
});
const scalar = (name, location, type) => ({name, in:location, required:location==='path', schema:{type}});
const parse = (path, operation, dialect = '3.1.0') => importOpenApiJson(JSON.stringify({
  openapi: dialect, paths: { [path]: { get: operation } },
}), 'api.json');
const bindings = [
  {in:'path',name:'ids',value:'a,b',serialization:'csv'},
  {in:'query',name:'tags',value:'blue,red',serialization:'repeat'},
  {in:'query',name:'scores',value:'1,-2,3',serialization:'csv'},
  {in:'query',name:'flags',value:'true,false',serialization:'space'},
  {in:'query',name:'weights',value:'0.1,-2.005',serialization:'pipe'},
  {in:'query',name:'amount',value:'12345678901234567890.0001'},
];
const parameters = [
  arr('ids','path','string'), arr('tags','query','string'), arr('scores','query','integer',{style:'form',explode:false}),
  arr('flags','query','boolean',{style:'spaceDelimited'}), arr('weights','query','number',{style:'pipeDelimited',explode:false}),
  scalar('amount','query','number'),
];
const inventory = parse('/orders/{ids}', { parameters, responses: { 200: { content: {
  'application/json': { schema: {type:'object', required:['ok'], properties:{ok:{type:'boolean'}}} },
} } } });
const id = inventory.operations[0].id;
const preview = (values, target=env) => boundRequestPreview(inventory,target,id,values);
const targetPath = '/orders/a,b?amount=12345678901234567890.0001&flags=true%20false&scores=1,-2,3&tags=blue&tags=red&weights=0.1%7C-2.005';

test('OpenAPI 3.0 and 3.1 retain homogeneous array metadata, correct default styles and explode', () => {
  for (const dialect of ['3.0.3','3.1.0']) {
    const report=parse('/orders/{ids}',{parameters},dialect);
    assert.deepEqual(report.diagnostics,[]);
    assert.equal(parameterizedChoices(report).length,1);
    assert.deepEqual(report.parameters[report.operations[0].id].map(p=>[p.scalarType,p.arrayItemType,p.arraySerialization]),[
      [undefined,'string','csv'],[undefined,'string','repeat'],[undefined,'integer','csv'],
      [undefined,'boolean','space'],[undefined,'number','pipe'],['number',undefined,undefined],
    ]);
  }
});

test('path simple, query form repeated/CSV, space and pipe serialize exactly and deterministically', () => {
  const first=preview(bindings);
  assert.equal(first.url,env.baseUrl+targetPath);
  assert.deepEqual(first,preview([...bindings].reverse()));
  assert.equal(preview([bindings[0]]).url,env.baseUrl+'/orders/a,b');
  assert.deepEqual(availableRequestPreviews(inventory,env),[]);
  assert.ok(Object.isFrozen(first.bindings) && first.bindings.every(Object.isFrozen));
  assert.equal(serializeBoundTarget('/{ids}/orders/{ids}',[bindings[0]]),'/a,b/orders/a,b');
  assert.equal(serializeBoundTarget('/orders,static/{ids}',[bindings[0]]),undefined);
  assert.equal(serializeBoundTarget('/../{ids}',[bindings[0]]),undefined);
  assert.equal(serializeBoundTarget('/orders//{ids}',[bindings[0]]),undefined);
});

test('exact decimal scalars and arrays do not round, accept no exponent or malformed lexeme', () => {
  for (const n of ['0','-0','0.01','-123.456','123456789012345678901234567890.000001']) assert.equal(validBindingValue('number',n),true);
  for (const n of ['NaN','Infinity','1e3','01','+1','.5','1.','0.1\n','1'.repeat(129)]) assert.equal(validBindingValue('number',n),false);
  assert.deepEqual(arrayBindingValues('number','0.01,-2.000000000001'),['0.01','-2.000000000001']);
  assert.deepEqual(arrayBindingValues('boolean','true,false'),['true','false']);
  assert.equal(arrayBindingValues('boolean','true,0'),undefined);
  assert.equal(arrayBindingValues('integer','1,2.5'),undefined);
});

test('arrays reject empty, oversized, nested or escaped values and protect exact delimiters', () => {
  for (const value of ['',',','a,','a,,b','a, b','a%2Fb,c','a/b,c','a&b,c','a?b,c','a|b,c','..,a','a,..','a,\n','[1,2]',Array(17).fill('a').join(','),'a'.repeat(129)+',b']) {
    assert.equal(arrayBindingValues('string',value),undefined);
    assert.throws(()=>preview([{...bindings[0],value}]),/INVALID_REQUEST_BINDINGS/);
  }
  assert.equal(arrayBindingValues('string',Array(16).fill('a').join(',')).length,16);
  for(const mode of ['repeat','pipe','space','unknown']) assert.equal(normalizeBindings([{...bindings[0],serialization:mode}]),undefined);
  assert.throws(()=>preview([{...bindings[0],serialization:undefined}]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview([bindings[0],{...bindings[1],serialization:'csv'}]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview([bindings[0],{...bindings[5],serialization:'csv'}]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview([bindings[0],{...bindings[1],extra:true}]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview([bindings[0],{...bindings[1],value:Array(16).fill('a'.repeat(128)).join(',')}]),/INVALID_REQUEST_BINDINGS/);
});

test('unsupported array metadata never silently drops constraints or permits sensitive parameters', () => {
  for (const parameter of [
    arr('q','query','string',{style:'deepObject'}),arr('q','query','string',{style:'pipeDelimited',explode:true}),
    arr('q','query','string',{style:'spaceDelimited',explode:true}),arr('q','query','object'),
    arr('q','query','string',{schema:{type:'array',items:{type:'string'},minItems:-1}}),
    arr('q','query','string',{schema:{type:'array',items:{type:'string',pattern:'x'}}}),
    arr('q','query','string',{allowReserved:true}),arr('token','query','string'),arr('q','header','string'),
    arr('q','cookie','string'),arr('q','query','string',{'x-sensitive':true}),
  ]) assert.deepEqual(parameterizedChoices(parse('/orders',{parameters:[parameter]})),[]);
  for(const style of ['deepObject','spaceDelimited','pipeDelimited','form']) assert.deepEqual(parameterizedChoices(parse('/orders/{q}',{parameters:[arr('q','path','string',{style})]})),[]);
  assert.deepEqual(parameterizedChoices(parse('/orders',{parameters:[scalar('q','query','number'),arr('q','query','string')]})),[]);
});

test('array order, mode and exact values are hash-bound and a new preview revokes approval', () => {
  const request=preview(bindings);
  const reordered=preview([{...bindings[0],value:'b,a'},...bindings.slice(1)]);
  const now=Date.now();
  const plan=createExecutionPlan(project,inventory,env,request,now);
  assert.notEqual(plan.sha256,createExecutionPlan(project,inventory,env,reordered,now).sha256);
  assert.ok(isCurrentPlan(plan,project,inventory,env,request,now));
  assert.ok(!isCurrentPlan(plan,project,inventory,env,reordered,now));
  const changed={...plan,request:{...plan.request,bindings:plan.request.bindings.map(b=>b.name==='tags'?{...b,serialization:'csv'}:b)}};
  assert.notEqual(canonicalPlan(plan),canonicalPlan(changed));
  const sessions=new ProjectSessions();
  sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inventory;sessions.environment=env;
  sessions.preview=request;const draft=sessions.buildPlan(now);assert.ok(sessions.approve(draft,now));
  sessions.preview=reordered;assert.equal(sessions.isApproved(now),false);
});

test('all locales display array type and mode but not user supplied values', () => {
  const request=preview([{...bindings[0],value:'private-canary,other'},...bindings.slice(1)]);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale);
    assert.ok(labels.bindingArrayPrompt && labels.bindingArrayInvalid);
    const state={trusted:true,hasWorkspace:true,project:'fixture',inventory,environment:env,preview:request};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes('string[]'));
    assert.ok(html.includes('repeat'));
    assert.ok(html.includes(labels.bindingRedacted));
    assert.ok(!html.includes('private-canary'));
    assert.ok(!html.includes(request.url));
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes(labels.bindingRedacted));
  }
});

test('real loopback receives the exact mixed request and rejects altered/rehashed targets', async(t)=>{
  const hits=[];
  const server=createServer((req,res)=>{
    hits.push(req.url);res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const target=localEnvironment('http://127.0.0.1:'+server.address().port);
  const request=preview(bindings,target);
  const plan=createExecutionPlan(project,inventory,target,request,Date.now());
  assert.deepEqual(hits,[]);
  const result=await executeDeclaredAssertions(inventory,plan,new AbortController().signal);
  assert.deepEqual(hits,[targetPath]);
  assert.equal(result.assertion.verdict,'PASS');
  assert.equal(result.schema.verdict,'PASS');
  assert.ok(!JSON.stringify(result).includes('blue'));
  const rehash=(candidate)=>({...candidate,sha256:createHash('sha256').update(canonicalPlan(candidate)).digest('hex')});
  for (const url of [request.url.replace('%20','+'),request.url.replace('%7C','|'),request.url+'&tags=extra',request.url.replace('/a,b','/a%2Cb')]){
    const bad=rehash({...plan,request:{...plan.request,url}});
    assert.deepEqual(await executeLocalPlan(bad,new AbortController().signal),{outcome:'blocked'});
  }
  const changed=rehash({...plan,request:{...plan.request,bindings:plan.request.bindings.map(b=>b.name==='tags'?{...b,serialization:'csv'}:b)}});
  assert.deepEqual(await executeLocalPlan(changed,new AbortController().signal),{outcome:'blocked'});
  assert.equal(hits.length,1);
});

test('editing the same request retains explicit assertions, replaces bindings and revokes approval', () => {
  const initial = Object.freeze({ ...preview(bindings), statusExpectation: '200', bodyExpectation: 'present', pointerExpectation: Object.freeze({pointer:'/ok',operator:'exists'}) });
  const values = [{...bindings[0],value:'b,a'},...bindings.slice(1)];
  const edited = editBoundRequestPreview(inventory,env,initial,values);
  assert.notEqual(edited.url,initial.url);
  assert.equal(edited.statusExpectation,'200');
  assert.equal(edited.bodyExpectation,'present');
  assert.deepEqual(edited.pointerExpectation,initial.pointerExpectation);
  assert.ok(Object.isFrozen(edited));
  assert.throws(()=>editBoundRequestPreview(inventory,env,{...initial,url:env.baseUrl+'/other'},values),/INVALID_REQUEST_BINDINGS/);
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inventory;sessions.environment=env;sessions.preview=initial;
  const now=Date.now();const plan=sessions.buildPlan(now);assert.ok(sessions.approve(plan,now));
  sessions.preview=edited;assert.equal(sessions.isApproved(now),false);assert.equal(sessions.plan(now),undefined);
  assert.notEqual(sessions.buildPlan(now).sha256,plan.sha256);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale);const state={trusted:true,hasWorkspace:true,project:'fixture',inventory,environment:env,preview:edited};
    assert.ok(renderPanel('a'.repeat(32),labels,state).includes('id="edit-bindings"'));
    assert.ok(renderPanel('a'.repeat(32),labels,state).includes(labels.bindingEdit));
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes('id="edit-bindings"'));
  }
  assert.equal(panelAction({action:'edit-bindings'}),'edit-bindings');
  assert.equal(panelAction({action:'edit-bindings',values:['injected']}),undefined);
});
