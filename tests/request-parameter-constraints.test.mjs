import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { importOpenApiYaml } from '../packages/adapters/src/openapi-yaml.ts';
import { boundRequestPreview, editBoundRequestPreview, parameterizedChoices } from '../packages/adapters/src/request-preview.ts';
import { validDeclaredParameterValue } from '../packages/adapters/src/parameter-validation.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const env=localEnvironment('http://127.0.0.1:8080');
const project='b'.repeat(32);
const p=(name,schema,extra={})=>({name,in:'query',schema,...extra});
const doc=(parameters,dialect='3.1.0')=>({openapi:dialect,paths:{'/orders':{get:{parameters,responses:{200:{content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}}}}}});
const parse=(parameters,dialect='3.1.0')=>importOpenApiJson(JSON.stringify(doc(parameters,dialect)),'api.json');
const metadata=(inventory)=>inventory.parameters[inventory.operations[0].id];
const preview=(inventory,bindings,target=env)=>boundRequestPreview(inventory,target,inventory.operations[0].id,bindings);
const q=(name,value,serialization)=>({in:'query',name,value,...(serialization?{serialization}:{})});
const closed=(properties,extra={})=>({type:'object',properties,additionalProperties:false,...extra});
const array=(items,extra={})=>({type:'array',items,...extra});
const valid=(schema,good,bad,dialect='3.1.0')=>{
  const inv=parse([p('q',schema)],dialect);
  assert.equal(parameterizedChoices(inv).length,1);
  const parameter=metadata(inv)[0];
  assert.equal(parameter.constrained,true);
  assert.ok(Object.isFrozen(parameter.validationRule));
  for(const value of good) assert.equal(validDeclaredParameterValue(parameter,value),true,value);
  for(const value of bad) assert.equal(validDeclaredParameterValue(parameter,value),false,value);
};

test('scalar length, enum and const constraints are enforced without coercion',()=>{
  valid({type:'string',minLength:2,maxLength:4},['ab','abcd'],['a','abcde']);
  valid({type:'string',enum:['north','south']},['north','south'],['east','NORTH']);
  valid({type:'integer',enum:[1,3]},['1','3'],['2','1.0']);
  valid({type:'boolean',const:false},['false'],['true','0']);
  valid({type:'string',const:'ok'},['ok'],['no']);
});

test('numeric bounds, multiples and both exclusive dialects preserve exact decimals',()=>{
  valid({type:'number',minimum:1,maximum:3},['1','1.000000000000000001','3'],['0.999999999999999999','3.000000000000000001']);
  valid({type:'number',exclusiveMinimum:1,exclusiveMaximum:3},['1.000000000000000001','2'],['1','3','3.000000000000000001']);
  valid({type:'number',minimum:1,exclusiveMinimum:true,maximum:3,exclusiveMaximum:false},['1.000000000000000001','3'],['1','3.000000000000000001'],'3.0.3');
  valid({type:'integer',minimum:-10,maximum:10,multipleOf:2},['-10','0','10'],['-11','1','12']);
  valid({type:'number',multipleOf:2},['2.000','-4.000'],['2.000000000000000001','0.2']);
});

test('supported formats must pass and do not expand the safe URI alphabet',()=>{
  valid({type:'string',format:'date'},['2024-02-29'],['2023-02-29','2026-13-01']);
  valid({type:'string',format:'uuid'},['123e4567-e89b-12d3-a456-426614174000'],['not-a-uuid']);
  valid({type:'string',format:'ipv4'},['127.0.0.1'],['999.0.0.1','01.2.3.4']);
  valid({type:'string',format:'hostname'},['example.test'],['a..b','-example']);
  valid({type:'integer',format:'int32'},['2147483647','-2147483648'],['2147483648','-2147483649']);
});

test('array cardinality, item constraints and exact semantic uniqueness',()=>{
  valid(array({type:'integer',minimum:1,maximum:4},{minItems:2,maxItems:3,uniqueItems:true}),['1,2','1,2,4'],['1','1,2,3,4','1,1','0,2','1,5']);
  valid(array({type:'number'},{uniqueItems:true}),['1,1.000000000000000001'],['1,1.0','0,-0']);
  valid(array({type:'string',minLength:2},{minItems:1,maxItems:2}),['ab','ab,cd'],['a','ab,c','ab,cd,ef']);
});

test('array contains bounds count semantic matches in OpenAPI 3.1',()=>{
  valid(array({type:'integer'},{contains:{type:'integer',minimum:5},minContains:1,maxContains:2}),['1,5','5,6,1'],['1,2','5,6,7']);
  assert.deepEqual(parameterizedChoices(parse([p('q',array({type:'integer'},{contains:{type:'integer'}}))],'3.0.3')),[]);
});

test('object property bounds, field constraints and dependentRequired compose',()=>{
  valid(closed({a:{type:'integer',minimum:1},b:{type:'string',minLength:2},c:{type:'boolean'}},{required:['a'],minProperties:2,maxProperties:3,dependentRequired:{b:['c']}}),
    ['a:1,c:true','a:1,b:ok,c:false'],['a:0,c:true','a:1','a:1,b:ok','a:1,b:x,c:true','a:1,c:0','a:1,extra:x']);
});

test('unsupported constraints and incompatible dialects fail closed, including rounded source numerics',()=>{
  for(const schema of [
    {type:'string',pattern:'^a+$'},{type:'string',format:'email'},{type:'integer',minimum:1.25},
    {type:'integer',multipleOf:0},{type:'number',exclusiveMinimum:true},{type:'string',minLength:-1},
    {type:'string',const:'x',nullable:true},array({type:'integer'},{minItems:-1}),
    closed({a:{type:'string',pattern:'x'}}),{type:['string','number']},
  ]) assert.deepEqual(parameterizedChoices(parse([p('q',schema)])),[]);
  assert.deepEqual(parameterizedChoices(parse([p('q',{type:'number',exclusiveMinimum:1})],'3.0.3')),[]);
  const rounded=JSON.stringify(doc([p('q',{type:'number',minimum:1})])).replace('"minimum":1','"minimum":1.000000000000000001');
  assert.deepEqual(parameterizedChoices(importOpenApiJson(rounded,'api.json')),[]);
  const custom={...doc([p('q',{type:'string',minLength:2})]),jsonSchemaDialect:'https://example.invalid/custom'};
  assert.deepEqual(parameterizedChoices(importOpenApiJson(JSON.stringify(custom),'api.json')),[]);
});

test('JSON and YAML imports use the same exact-source and constraint rules',()=>{
  const yaml='openapi: 3.1.0\npaths:\n  /orders:\n    get:\n      parameters:\n        - name: q\n          in: query\n          schema:\n            type: integer\n            minimum: 1\n            maximum: 3\n';
  const inv=importOpenApiYaml(yaml,'api.yaml');
  assert.equal(parameterizedChoices(inv).length,1);
  assert.equal(preview(inv,[q('q','2')]).url,env.baseUrl+'/orders?q=2');
  assert.throws(()=>preview(inv,[q('q','4')]),/INVALID_REQUEST_BINDINGS/);
  assert.deepEqual(parameterizedChoices(importOpenApiYaml(yaml.replace('minimum: 1','minimum: 1.000000000000000001'),'api.yaml')),[]);
});

test('inherited constrained parameters may be overridden explicitly but not bypassed in plans',()=>{
  const d=doc([p('q',{type:'integer',minimum:2})]);
  d.paths['/orders'].parameters=[p('q',{type:'integer',minimum:5})];
  const inv=importOpenApiJson(JSON.stringify(d),'api.json');
  const request=preview(inv,[q('q','2')]);
  const now=Date.now();
  const plan=createExecutionPlan(project,inv,env,request,now);
  assert.ok(isCurrentPlan(plan,project,inv,env,request,now));
  assert.throws(()=>preview(inv,[q('q','1')]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>createExecutionPlan(project,inv,env,{...request,url:env.baseUrl+'/orders?q=1',bindings:[q('q','1')]},now),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>editBoundRequestPreview(inv,env,request,[q('q','1')]),/INVALID_REQUEST_BINDINGS/);
  const sessions=new ProjectSessions();sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inv;sessions.environment=env;sessions.preview=request;
  const draft=sessions.buildPlan(now);assert.ok(sessions.approve(draft,now));
  sessions.preview=editBoundRequestPreview(inv,env,request,[q('q','3')]);assert.equal(sessions.isApproved(now),false);
});

test('optional constrained parameters can be omitted but required parameters cannot',()=>{
  const optional=parse([p('q',{type:'string',minLength:2})]);
  assert.equal(preview(optional,[]).url,env.baseUrl+'/orders');
  const required=parse([p('q',{type:'string',minLength:2},{required:true})]);
  assert.throws(()=>preview(required,[]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview(required,[q('q','a')]),/INVALID_REQUEST_BINDINGS/);
});

test('all locales show generic constraint hints without literal declarations or entered values',()=>{
  const enteredCanary = 'private-canary-request-57-entered';
  const unenteredCanary = 'private-canary-request-57-unused';
  const inv=parse([p('q',{type:'string',enum:[enteredCanary,unenteredCanary]})]);
  const request=preview(inv,[q('q',enteredCanary)]);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale);
    const state={trusted:true,hasWorkspace:true,project:'fixture',inventory:inv,environment:env,preview:request};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes(labels.bindingConstraintHint));
    assert.ok(labels.bindingConstraintInvalid);
    assert.ok(html.includes('class="secondary"'), 'normal UI must remain present');
    assert.ok(!html.includes(enteredCanary), 'entered value must not leak');
    assert.ok(!html.includes(unenteredCanary), 'unused enum value must not leak');
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes(labels.bindingConstraintHint));
  }
});

test('mixed constrained request reaches real loopback only after successful validation',async(t)=>{
  const hits=[];
  const server=createServer((req,res)=>{hits.push(req.url);res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const target=localEnvironment('http://127.0.0.1:'+server.address().port);
  const inv=parse([
    p('page',{type:'integer',minimum:1,maximum:3}),
    p('ids',array({type:'integer',minimum:1},{minItems:2,uniqueItems:true})),
    p('filter',closed({kind:{type:'string',enum:['active']},amount:{type:'number',minimum:1}},{required:['kind','amount']}),{style:'deepObject',explode:true}),
  ]);
  const good=[q('page','2'),q('ids','1,2','repeat'),q('filter','kind:active,amount:1.000000000000000001','object-deep')];
  assert.throws(()=>preview(inv,[q('page','0'),...good.slice(1)],target),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview(inv,[good[0],q('ids','1,1','repeat'),good[2]],target),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview(inv,[...good.slice(0,2),q('filter','kind:active,amount:0.999999999999999999','object-deep')],target),/INVALID_REQUEST_BINDINGS/);
  assert.deepEqual(hits,[]);
  const plan=createExecutionPlan(project,inv,target,preview(inv,good,target),Date.now());
  const result=await executeDeclaredAssertions(inv,plan,new AbortController().signal);
  assert.deepEqual(hits,['/orders?filter%5Bamount%5D=1.000000000000000001&filter%5Bkind%5D=active&ids=1&ids=2&page=2']);
  assert.equal(result.assertion.verdict,'PASS');
  assert.equal(result.schema.verdict,'PASS');
});
