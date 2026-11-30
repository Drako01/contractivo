import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
const now=Date.now(), inventory=manualInventory([{method:'GET',path:'/health'}]),env=localEnvironment('http://127.0.0.1:8080');
const plan=createExecutionPlan('a'.repeat(32),inventory,env,availableRequestPreviews(inventory,env)[0],now);
const pass={verdict:'PASS',reason:'matched'},skip={verdict:'SKIP',reason:'noExpectation'};
const result={observation:{outcome:'observed',status:200,bytes:0},assertion:skip,media:skip,headers:skip,body:skip,schema:skip,manualStatus:skip,manualBody:skip,manualHeaders:[],pointer:pass,pointers:[]};
test('history survives root switch but never crosses projects or trust removal',()=>{
  const s=new ProjectSessions();s.reconcile(['one','two'],true);s.select('one');
  const a=s.evidence.append(plan,result,now,now);
  s.select('two');assert.equal(s.evidence.reports(now).length,0);
  s.select('one');assert.equal(s.evidence.reports(now)[0].runId,a.runId);
  s.reconcile(['two'],true);assert.equal(s.evidence,undefined);
  s.reconcile(['one','two'],true);s.select('one');assert.equal(s.evidence.reports(now).length,0);
  const h=s.evidence;h.append(plan,result,now,now);s.reconcile(['one'],false);
  assert.equal(h.reports(now).length,0);assert.equal(s.evidence,undefined);
});
test('central evidence section localizes all actions and blocks untrusted or injected messages',()=>{
  const s=new ProjectSessions();s.reconcile(['one'],true);s.select('one');
  const h=s.evidence,a=h.append(plan,result,now,now);h.chooseBaseline(a.runId,now);h.append(plan,result,now,now);h.compareLatest(true,now);
  for(const locale of ['en','es-AR','pt-BR']){
    const labels=labelsFor(locale),state={trusted:true,hasWorkspace:true,project:'one',evidence:h.view(now)};
    const html=renderPanel('a'.repeat(32),labels,state);
    for(const label of ['evidenceTitle','evidenceExport','evidenceBaseline','evidenceCompare','evidenceClear','evidenceRecent'])assert.ok(html.includes(labels[label]),label);
    assert.ok(html.includes(a.runId));assert.ok(!renderPanel('a'.repeat(32),labels,{...state,trusted:false}).includes(a.runId));
    assert.ok(!renderPanel('a'.repeat(32),labels,{...state,project:undefined}).includes(a.runId));
  }
  for(const action of ['evidence-baseline','evidence-compare','evidence-clear-baseline','evidence-clear','evidence-export']){
    assert.equal(panelAction({action}),action);assert.equal(panelAction({action,path:'/outside'}),undefined);
  }
});
