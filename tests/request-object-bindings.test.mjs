import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { boundRequestPreview, editBoundRequestPreview, parameterizedChoices } from '../packages/adapters/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { objectBindingEntries, validObjectBinding, serializeBoundTarget, normalizeBindings } from '../packages/core/src/request-bindings.ts';
import { canonicalPlan } from '../packages/core/src/execution-plan.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const env=localEnvironment('http://127.0.0.1:8080');
const project='c'.repeat(32);
const obj=(name,location,properties,required=[],extra={})=>({name,in:location,required:location==='path',schema:{type:'object',properties,required,additionalProperties:false},...extra});
const scalar=(name,location,type)=>({name,in:location,required:location==='path',schema:{type}});
const parse=(path,parameters,dialect='3.1.0')=>importOpenApiJson(JSON.stringify({openapi:dialect,paths:{[path]:{get:{parameters,responses:{200:{content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}}}}}}),'api.json');
const params=[
  obj('left','path',{id:{type:'integer'},zone:{type:'string'}},['id']),
  obj('right','path',{active:{type:'boolean'},rank:{type:'number'}},['active'],{explode:true}),
  obj('filter','query',{color:{type:'string'},size:{type:'integer'}},['color'],{explode:false}),
  obj('options','query',{sort:{type:'string'},limit:{type:'integer'}},['sort']),
  obj('deep','query',{amount:{type:'number'},enabled:{type:'boolean'}},['amount'],{style:'deepObject',explode:true}),
  scalar('page','query','integer'),
];
const bindings=[
  {in:'path',name:'left',value:'zone:north,id:7',serialization:'object-csv'},
  {in:'path',name:'right',value:'rank:1.25,active:true',serialization:'object-pairs'},
  {in:'query',name:'filter',value:'size:2,color:blue',serialization:'object-csv'},
  {in:'query',name:'options',value:'sort:asc,limit:10',serialization:'object-form'},
  {in:'query',name:'deep',value:'enabled:false,amount:0.000000000000001',serialization:'object-deep'},
  {in:'query',name:'page',value:'3'},
];
const inventory=parse('/orders/{left}/{right}',params);
const id=inventory.operations[0].id;
const preview=(values,target=env)=>boundRequestPreview(inventory,target,id,values);
const targetPath='/orders/id,7,zone,north/active=true,rank=1.25?deep%5Bamount%5D=0.000000000000001&deep%5Benabled%5D=false&filter=color,blue,size,2&limit=10&sort=asc&page=3';

test('both dialects compile only closed flat objects with declared scalar fields and supported styles',()=>{
  for(const dialect of ['3.0.3','3.1.0']){
    const result=parse('/orders/{left}/{right}',params,dialect);
    assert.deepEqual(result.diagnostics,[]);
    assert.equal(parameterizedChoices(result).length,1);
    const parameters=result.parameters[result.operations[0].id];
    assert.deepEqual(parameters.map(p=>p.objectSerialization),['object-csv','object-pairs','object-csv','object-form','object-deep',undefined]);
    assert.deepEqual(parameters[0].objectFields,[{name:'id',type:'integer',required:true},{name:'zone',type:'string',required:false}]);
    assert.ok(Object.isFrozen(parameters[0].objectFields)&&parameters[0].objectFields.every(Object.isFrozen));
  }
});

test('all supported object serialization modes generate canonical targets without input delimiter injection',()=>{
  const request=preview(bindings);
  assert.equal(request.url,env.baseUrl+targetPath);
  assert.deepEqual(request,preview([...bindings].reverse().map(b=>({...b,value:b.serialization?b.value.split(',').reverse().join(','):b.value}))));
  assert.equal(preview(bindings.slice(0,2)).url,env.baseUrl+'/orders/id,7,zone,north/active=true,rank=1.25');
  assert.ok(Object.isFrozen(request.bindings)&&request.bindings.every(Object.isFrozen));
  assert.equal(serializeBoundTarget('/{left}/{left}',[bindings[0]]),'/id,7,zone,north/id,7,zone,north');
  assert.equal(serializeBoundTarget('/../{left}',[bindings[0]]),undefined);
  assert.equal(serializeBoundTarget('/literal=x/{left}',[bindings[0]]),undefined);
});

test('object parser rejects duplicate, unknown, unsafe, missing and incorrectly typed properties',()=>{
  for(const value of ['',',','id:','id:1,id:2','id:1,','id:1,zone:..','id:1,zone:a/b','id:1,zone:a%2Fb','id:1,zone:a&b','id:1,zone:a=b','id:1,zone:a:b','id:1,token:x','constructor:x','prototype:x','__proto__:x','id:1\n','id:1,zone:a b',Array.from({length:9},(_,i)=>'x'+i+':v').join(',')]) {
    assert.equal(objectBindingEntries(value),undefined);
    assert.throws(()=>preview([{...bindings[0],value},bindings[1]]),/INVALID_REQUEST_BINDINGS/);
  }
  const fields=inventory.parameters[id][0].objectFields;
  assert.equal(validObjectBinding(fields,'zone:north'),false);
  assert.equal(validObjectBinding(fields,'id:1,extra:yes'),false);
  assert.equal(validObjectBinding(fields,'id:1.2'),false);
  assert.equal(validObjectBinding(fields,'id:9007199254740993'),false);
  assert.equal(validObjectBinding(fields,'id:-2'),true);
  assert.deepEqual(objectBindingEntries('zone:north,id:7'),[['id','7'],['zone','north']]);
  assert.throws(()=>preview([bindings[0],{...bindings[1],value:'active:1'}]),/INVALID_REQUEST_BINDINGS/);
  assert.throws(()=>preview([{...bindings[0],serialization:'object-pairs'},bindings[1]]),/INVALID_REQUEST_BINDINGS/);
  assert.equal(normalizeBindings([{...bindings[0],serialization:'object-deep'}]),undefined);
});

test('nested, open, constrained, sensitive or ambiguous object declarations remain non-executable',()=>{
  const base=obj('q','query',{a:{type:'string'}});
  const schema=base.schema;
  const invalid=[
    {...base,schema:{...schema,additionalProperties:true}},
    {...base,schema:{...schema,additionalProperties:undefined}},
    {...base,schema:{...schema,properties:{}}},
    {...base,schema:{...schema,properties:{a:{type:'object'}}}},
    {...base,schema:{...schema,properties:{a:{type:'string',minLength:-1}}}},
    {...base,schema:{...schema,properties:{token:{type:'string'}}}},
    {...base,schema:{...schema,required:['missing']}},
    {...base,schema:{...schema,required:['a','a']}},
    {...base,schema:{...schema,minProperties:-1}},
    {...base,schema:{...schema,properties:Object.fromEntries(Array.from({length:9},(_,i)=>['x'+i,{type:'string'}]))}},
    {...base,style:'deepObject'},
    {...base,style:'deepObject',explode:false},
    {...base,style:'pipeDelimited'},
    {...base,allowReserved:true},
  ];
  for(const parameter of invalid) assert.deepEqual(parameterizedChoices(parse('/orders',[parameter])),[]);
  for (const key of ['constructor', 'prototype', '__proto__']) {
    const parameter = {...base,schema:{...schema,properties:{[key]:{type:'string'}}}};
    assert.throws(()=>parse('/orders',[parameter]),/UNSAFE_KEY/);
  }
});

test('potential collisions are excluded before user input; transport rejects actual collisions',()=>{
  const first=obj('first','query',{a:{type:'string'},b:{type:'integer'}});
  const second=obj('second','query',{b:{type:'string'}});
  assert.deepEqual(parameterizedChoices(parse('/orders',[first,second])),[]);
  assert.deepEqual(parameterizedChoices(parse('/orders',[first,scalar('a','query','string')])),[]);
  assert.equal(parameterizedChoices(parse('/orders',[first,{...second,explode:false}])).length,1);
  const raw=[{in:'query',name:'first',value:'a:x',serialization:'object-form'},{in:'query',name:'a',value:'y'}];
  assert.equal(serializeBoundTarget('/orders',raw),undefined);
  assert.equal(serializeBoundTarget('/orders',[raw[0],{in:'query',name:'second',value:'a:y',serialization:'object-form'}]),undefined);
});

test('canonical object order is stable and editing changes exact hash while preserving assertions',()=>{
  const now=Date.now();
  const request=Object.freeze({...preview(bindings),statusExpectation:'200'});
  const plan=createExecutionPlan(project,inventory,env,request,now);
  const reordered=preview([...bindings].reverse());
  assert.equal(createExecutionPlan(project,inventory,env,{...reordered,statusExpectation:'200'},now).sha256,plan.sha256);
  const edited=editBoundRequestPreview(inventory,env,request,[{...bindings[0],value:'id:8,zone:north'},...bindings.slice(1)]);
  assert.equal(edited.statusExpectation,'200');
  assert.ok(!isCurrentPlan(plan,project,inventory,env,edited,now));
  const sessions=new ProjectSessions();
  sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inventory;sessions.environment=env;sessions.preview=request;
  const draft=sessions.buildPlan(now);assert.ok(sessions.approve(draft,now));
  sessions.preview=edited;assert.equal(sessions.isApproved(now),false);
});

test('all locales show object metadata and hide supplied values',()=>{
  const request=preview([{...bindings[0],value:'id:7,zone:private-canary'},...bindings.slice(1)]);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale);
    assert.ok(labels.bindingObjectPrompt&&labels.bindingObjectInvalid);
    const state={trusted:true,hasWorkspace:true,project:'fixture',inventory,environment:env,preview:request};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes('object-deep'));
    assert.ok(html.includes('id:integer*'));
    assert.ok(!html.includes('private-canary'));
    assert.ok(!html.includes(request.url));
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes('id="edit-bindings"'));
  }
});

test('loopback observes exact mixed object target and rejects altered or rehashed serialized targets',async(t)=>{
  const hits=[];
  const server=createServer((req,res)=>{hits.push(req.url);res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');});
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
  assert.ok(!JSON.stringify(result).includes('north'));
  const rehash=(p)=>({...p,sha256:createHash('sha256').update(canonicalPlan(p)).digest('hex')});
  for(const url of [request.url.replace('%5B','['),request.url.replace('active=true','active=false'),request.url+'&sort=desc',request.url.replace('id,7','id%2C7')]){
    assert.deepEqual(await executeLocalPlan(rehash({...plan,request:{...plan.request,url}}),new AbortController().signal),{outcome:'blocked'});
  }
  assert.equal(hits.length,1);
});
