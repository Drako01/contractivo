import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { boundRequestPreview, editBoundRequestPreview, parameterizedChoices } from '../packages/adapters/src/request-preview.ts';
import { normalizeBindings, serializeBoundTarget } from '../packages/core/src/request-bindings.ts';
import { canonicalPlan } from '../packages/core/src/execution-plan.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';

const env=localEnvironment('http://127.0.0.1:8080');
const project='c'.repeat(32);
const scalar={type:'string'};
const array={type:'array',items:{type:'integer'}};
const object={type:'object',properties:{id:{type:'integer'},zone:{type:'string'}},required:['id'],additionalProperties:false};
const parameter=(name,schema,style,explode,location='path')=>({name,in:location,required:location==='path',schema,style,...(explode===undefined?{}:{explode})});
const parse=(path,parameters,dialect='3.1.0')=>importOpenApiJson(JSON.stringify({openapi:dialect,paths:{[path]:{get:{parameters,responses:{200:{content:{'application/json':{schema:{type:'object',required:['ok'],properties:{ok:{type:'boolean'}}}}}}}}}}}),'api.json');
const b=(name,value,pathStyle,serialization)=>({in:'path',name,value,...(serialization?{serialization}:{}),...(pathStyle?{pathStyle}:{})});
const make=(schema,style,explode,dialect='3.1.0')=>parse('/orders/{q}',[parameter('q',schema,style,explode)],dialect);
const preview=(inv,bindings,target=env)=>boundRequestPreview(inv,target,inv.operations[0].id,bindings);

const cases=[
  [scalar,'label',false,'label',undefined,'blue','/.blue'],
  [scalar,'label',true,'label-explode',undefined,'blue','/.blue'],
  [scalar,'matrix',false,'matrix',undefined,'blue','/;q=blue'],
  [scalar,'matrix',true,'matrix-explode',undefined,'blue','/;q=blue'],
  [array,'label',false,'label','csv','1,2','/.1,2'],
  [array,'label',true,'label-explode','csv','1,2','/.1.2'],
  [array,'matrix',false,'matrix','csv','1,2','/;q=1,2'],
  [array,'matrix',true,'matrix-explode','csv','1,2','/;q=1;q=2'],
  [object,'label',false,'label','object-csv','zone:north,id:2','/.id,2,zone,north'],
  [object,'label',true,'label-explode','object-csv','zone:north,id:2','/.id=2.zone=north'],
  [object,'matrix',false,'matrix','object-csv','zone:north,id:2','/;q=id,2,zone,north'],
  [object,'matrix',true,'matrix-explode','object-csv','zone:north,id:2','/;id=2;zone=north'],
];
test('both OpenAPI dialects serialize all twelve scalar, array and object path style combinations',()=>{
  for(const dialect of ['3.0.3','3.1.0']) for(const [schema,style,explode,mode,serialization,value,suffix] of cases){
    const inv=make(schema,style,explode,dialect);
    assert.deepEqual(inv.diagnostics,[]);
    assert.equal(parameterizedChoices(inv).length,1);
    assert.equal(inv.parameters[inv.operations[0].id][0].pathStyle,mode);
    assert.equal(preview(inv,[b('q',value,mode,serialization)]).url,env.baseUrl+'/orders'+suffix);
  }
});
test('omitted explode uses false for both label and matrix',()=>{
  for(const style of ['label','matrix']){
    const inv=make(array,style,undefined);
    assert.equal(inv.parameters[inv.operations[0].id][0].pathStyle,style);
    assert.equal(preview(inv,[b('q','1,2',style,'csv')]).url,env.baseUrl+'/orders'+(style==='label'?'/.1,2':'/;q=1,2'));
  }
});
test('style is only valid in path, with full segment template and exact declared mode',()=>{
  for(const style of ['label','matrix']){
    assert.deepEqual(parameterizedChoices(parse('/orders',[parameter('q',scalar,style,true,'query')])),[]);
    assert.deepEqual(parameterizedChoices(parse('/orders/{q}.json',[parameter('q',scalar,style,true)])),[]);
    const inv=make(scalar,style,true);
    assert.throws(()=>preview(inv,[b('q','blue',style)]),/INVALID_REQUEST_BINDINGS/);
    assert.throws(()=>preview(inv,[b('q','blue')]),/INVALID_REQUEST_BINDINGS/);
  }
  assert.equal(normalizeBindings([{in:'query',name:'q',value:'blue',pathStyle:'label'}]),undefined);
  assert.equal(normalizeBindings([b('q','blue','unknown')]),undefined);
  assert.equal(normalizeBindings([b('q','id:1','matrix','object-pairs')]),undefined);
});
test('ambiguous exploded-label dot delimiters fail closed, while nonexploded values stay valid',()=>{
  const schema={type:'array',items:{type:'string'}};
  assert.throws(()=>preview(make(schema,'label',true),[b('q','a.b,c','label-explode','csv')]),/INVALID_REQUEST_BINDINGS/);
  assert.equal(preview(make(schema,'label',false),[b('q','a.b,c','label','csv')]).url,env.baseUrl+'/orders/.a.b,c');
  assert.throws(()=>preview(make(object,'label',true),[b('q','id:1,zone:a.b','label-explode','object-csv')]),/INVALID_REQUEST_BINDINGS/);
  assert.equal(normalizeBindings([b('q','a.b:x','label-explode','object-csv')]),undefined);
  assert.equal(preview(make(scalar,'label',true),[b('q','a.b','label-explode')]).url,env.baseUrl+'/orders/.a.b');
});
test('injection, path traversal, unsafe names and excessive targets remain rejected',()=>{
  for(const value of ['a;b','a=b','a/b','a%2Fb','a?b','a#b','a\n','..','.','a b']) assert.equal(normalizeBindings([b('q',value,'matrix')]),undefined);
  assert.equal(serializeBoundTarget('/../{q}',[b('q','blue','matrix')]),undefined);
  assert.equal(serializeBoundTarget('/literal;unsafe/{q}',[b('q','blue','matrix')]),undefined);
  assert.equal(serializeBoundTarget('/{q}',[b('token','blue','matrix')]),undefined);
  assert.equal(serializeBoundTarget('/{q}',[b('q',Array(16).fill('a'.repeat(128)).join(','),'matrix-explode','csv')]),undefined);
});
test('declared constraints apply before style serialization',()=>{
  const inv=make({type:'array',items:{type:'integer',minimum:1},minItems:2,uniqueItems:true},'matrix',true);
  assert.equal(preview(inv,[b('q','1,2','matrix-explode','csv')]).url,env.baseUrl+'/orders/;q=1;q=2');
  for(const value of ['1','1,1','0,2']) assert.throws(()=>preview(inv,[b('q',value,'matrix-explode','csv')]),/INVALID_REQUEST_BINDINGS/);
});
test('path styles are hash-bound even when exploded and nonexploded scalar URLs match',()=>{
  const inv=make(scalar,'label',true);
  const request=preview(inv,[b('q','blue','label-explode')]);
  const now=Date.now();
  const plan=createExecutionPlan(project,inv,env,request,now);
  const changed={...plan,request:{...request,bindings:[b('q','blue','label')]}};
  assert.notEqual(canonicalPlan(plan),canonicalPlan(changed));
  assert.throws(()=>createExecutionPlan(project,inv,env,changed.request,now),/INVALID_REQUEST_BINDINGS/);
  const next=editBoundRequestPreview(inv,env,request,[b('q','red','label-explode')]);
  assert.equal(next.url,env.baseUrl+'/orders/.red');
  assert.ok(!isCurrentPlan(plan,project,inv,env,next,now));
  const sessions=new ProjectSessions();sessions.reconcile(['one'],true);sessions.select('one');sessions.inventory=inv;sessions.environment=env;sessions.preview=request;
  const draft=sessions.buildPlan(now);assert.ok(sessions.approve(draft,now));sessions.preview=next;assert.equal(sessions.isApproved(now),false);
});
test('all locales display style metadata and redact values',()=>{
  const inv=make(scalar,'matrix',true);
  const request=preview(inv,[b('q','private-path-style-canary-58','matrix-explode')]);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale);
    const state={trusted:true,hasWorkspace:true,project:'fixture',inventory:inv,environment:env,preview:request};
    const html=renderPanel('a'.repeat(32),labels,state);
    assert.ok(html.includes('matrix-explode'));assert.ok(html.includes(labels.bindingRedacted));
    assert.ok(!html.includes('private-path-style-canary-58'));assert.ok(!html.includes(request.url));
  }
});
test('real loopback receives mixed label/matrix segments, rejects altered targets',async(t)=>{
  const hits=[];
  const server=createServer((req,res)=>{hits.push(req.url);res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
  const target=localEnvironment('http://127.0.0.1:'+server.address().port);
  const inv=parse('/orders/{left}/{right}/{last}',[
    parameter('left',array,'label',true),parameter('right',object,'matrix',true),parameter('last',scalar,'matrix',false),
    parameter('page',{type:'integer'},'form',false,'query'),
  ]);
  const request=preview(inv,[b('left','1,2','label-explode','csv'),b('right','zone:north,id:7','matrix-explode','object-csv'),b('last','blue','matrix'),{in:'query',name:'page',value:'2'}],target);
  const plan=createExecutionPlan(project,inv,target,request,Date.now());
  assert.deepEqual(hits,[]);
  const result=await executeDeclaredAssertions(inv,plan,new AbortController().signal);
  assert.deepEqual(hits,['/orders/.1.2/;id=7;zone=north/;last=blue?page=2']);
  assert.equal(result.assertion.verdict,'PASS');assert.equal(result.schema.verdict,'PASS');
  assert.ok(!JSON.stringify(result).includes('north'));
  const rehash=(p)=>({...p,sha256:createHash('sha256').update(canonicalPlan(p)).digest('hex')});
  for(const url of [request.url.replace('.1.2','.1,2'),request.url.replace(';id=7','%3Bid=7'),request.url.replace(';last=blue',';last=red'),request.url+'&page=3']){
    assert.deepEqual(await executeLocalPlan(rehash({...plan,request:{...plan.request,url}}),new AbortController().signal),{outcome:'blocked'});
  }
  assert.equal(hits.length,1);
});
