import assert from 'node:assert/strict';
import test from 'node:test';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { canonicalPlan, PLAN_TTL_MS } from '../packages/core/src/execution-plan.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';

const inventory = manualInventory([{ method: 'GET', path: '/health' }]);
const environment = localEnvironment('http://127.0.0.1:8080');
const preview = staticRequestPreview(inventory.operations[0], environment);
const id = 'c'.repeat(32);
const now = 1000000;
const build = () => createExecutionPlan(id, inventory, environment, preview, now);

test('plan is deterministic, immutable and bound to scope, target, operation and expiry', () => {
  const plan = build();
  assert.equal(plan.sha256, build().sha256);
  assert.match(plan.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.request));
  assert.equal(plan.expiresAt, now + PLAN_TTL_MS);
  assert.notEqual(createExecutionPlan('b'.repeat(32), inventory, environment, preview, now).sha256, plan.sha256);
  assert.notEqual(createExecutionPlan(id, inventory, environment, preview, now + 1).sha256, plan.sha256);
  assert.ok(!canonicalPlan(plan).includes('file:///'));
  assert.throws(() => createExecutionPlan(id, inventory, environment, preview, Number.MAX_SAFE_INTEGER), /INVALID_PLAN_CONTEXT/);
});

test('plan revalidation rejects expiry, future creation, altered fields and stale previews', () => {
  const plan = build();
  const current = (p, time = now, project = id) => isCurrentPlan(p, project, inventory, environment, preview, time);
  assert.ok(current(plan));
  assert.ok(current(plan, now + PLAN_TTL_MS - 1));
  assert.ok(!current(plan, now + PLAN_TTL_MS));
  assert.ok(!current(plan, now - 1));
  assert.ok(!current(plan, now, 'b'.repeat(32)));
  assert.ok(!current({ ...plan, runTimeoutMs: 1 }));
  assert.ok(!current({ ...plan, request: { ...plan.request, url: 'http://127.0.0.1:8080/other' } }));
  assert.throws(() => createExecutionPlan(id, inventory, environment, { ...preview, requestTimeoutMs: 1 }, now), /STALE_REQUEST_PREVIEW/);
  assert.throws(() => createExecutionPlan(id, inventory, localEnvironment('http://127.0.0.1:8081'), preview, now), /STALE_REQUEST_PREVIEW/);
});

test('session plan is invalidated by review, contract, environment, project or trust changes', () => {
  const sessions = new ProjectSessions();
  sessions.reconcile(['one', 'two'], true);
  sessions.select('one');
  sessions.inventory = inventory;
  sessions.environment = environment;
  sessions.preview = preview;
  assert.ok(sessions.buildPlan(now));
  assert.ok(sessions.plan(now));
  sessions.preview = preview;
  assert.equal(sessions.plan(now), undefined);
  sessions.buildPlan(now);
  sessions.environment = environment;
  assert.equal(sessions.plan(now), undefined);
  sessions.preview = preview;
  sessions.buildPlan(now);
  sessions.inventory = inventory;
  assert.equal(sessions.plan(now), undefined);
  sessions.preview = preview;
  const first = sessions.buildPlan(now);
  sessions.select('two');
  sessions.select('one');
  assert.equal(sessions.plan(now), undefined);
  sessions.preview = preview;
  assert.notEqual(sessions.buildPlan(now).projectId, first.projectId);
  assert.equal(sessions.plan(now + PLAN_TTL_MS), undefined);
  sessions.buildPlan(now);
  sessions.reconcile(['one', 'two'], false);
  assert.equal(sessions.plan(now), undefined);
});

test('central plan draft is localized, not an execution action and hidden without trust', () => {
  const plan = build();
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview, plan };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.planHint));
    assert.ok(html.includes(plan.sha256));
    assert.ok(!html.includes(plan.projectId));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(plan.sha256));
  }
  assert.equal(panelAction({ action: 'build-plan' }), 'build-plan');
  assert.equal(panelAction({ action: 'build-plan', hash: 'forged' }), undefined);
  assert.equal(panelAction({ action: 'run' }), undefined);
});

test('explicit body expectation changes the plan hash, is visible, and invalidates prior consent', () => {
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'], true);
  sessions.select('one');
  sessions.inventory = inventory;
  sessions.environment = environment;
  sessions.preview = preview;
  const initial = sessions.buildPlan(now);
  assert.ok(sessions.approve(initial, now));
  const explicit = Object.freeze({ ...preview, bodyExpectation: 'present' });
  sessions.preview = explicit;
  assert.equal(sessions.isApproved(now), false);
  const plan = sessions.buildPlan(now);
  assert.notEqual(plan.sha256, initial.sha256);
  assert.equal(plan.request.bodyExpectation, 'present');
  assert.ok(!isCurrentPlan(plan, plan.projectId, inventory, environment, preview, now));
  assert.throws(() => createExecutionPlan(id, inventory, environment, { ...preview, bodyExpectation: 'arbitrary' }, now), /STALE_REQUEST_PREVIEW/);
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview: explicit, plan };
    assert.ok(renderPanel('a'.repeat(32), labels, state).includes(labels.manualBodyPresent));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.manualBodyConfigure));
  }
  assert.equal(panelAction({ action: 'configure-body' }), 'configure-body');
  assert.equal(panelAction({ action: 'configure-body', expectation: 'absent' }), undefined);
});
