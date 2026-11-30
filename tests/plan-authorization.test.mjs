import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { PLAN_TTL_MS } from '../packages/core/src/execution-plan.ts';
import { renderPanel, panelAction } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';

const inventory = manualInventory([{ method: 'GET', path: '/health' }]);
const environment = localEnvironment('http://127.0.0.1:8080');
const preview = staticRequestPreview(inventory.operations[0], environment);
const now = 1000000;
function setup() {
  const sessions = new ProjectSessions();
  sessions.reconcile(['one', 'two'], true);
  sessions.select('one');
  sessions.inventory = inventory;
  sessions.environment = environment;
  sessions.preview = preview;
  const plan = sessions.buildPlan(now);
  return { sessions, plan };
}

test('approval is explicit, tied to the current draft object, and consumed at most once', () => {
  const { sessions, plan } = setup();
  assert.equal(sessions.isApproved(now), false);
  assert.equal(sessions.consumeApproval(plan, now), undefined);
  assert.equal(sessions.approve({ ...plan }, now), false);
  assert.equal(sessions.approve(plan, now), true);
  assert.equal(sessions.isApproved(now), true);
  assert.equal(sessions.consumeApproval({ ...plan }, now), undefined);
  assert.equal(sessions.consumeApproval(plan, now), plan);
  assert.equal(sessions.consumeApproval(plan, now), undefined);
  assert.equal(sessions.approve(plan, now), false);
  assert.equal(sessions.isApproved(now), false);
});

test('approval is revoked on replacement, context changes, trust loss and expiration', () => {
  for (const invalidate of [
    (s) => s.revokeApproval(),
    (s) => s.buildPlan(now),
    (s) => { s.preview = preview; },
    (s) => { s.environment = environment; },
    (s) => { s.inventory = inventory; },
    (s) => s.select('two'),
    (s) => s.reconcile(['two'], true),
    (s) => s.reconcile(['one', 'two'], false),
  ]) {
    const { sessions, plan } = setup();
    assert.ok(sessions.approve(plan, now));
    invalidate(sessions);
    assert.equal(sessions.isApproved(now), false);
    assert.equal(sessions.consumeApproval(plan, now), undefined);
  }
  const { sessions, plan } = setup();
  assert.ok(sessions.approve(plan, now));
  assert.equal(sessions.consumeApproval(plan, now + PLAN_TTL_MS), undefined);
  assert.equal(sessions.isApproved(now), false);
});

test('panel offers authorization intent and revocation, not an execution action or user-provided hash', () => {
  const { plan } = setup();
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview, plan };
    const draft = renderPanel('a'.repeat(32), labels, state);
    assert.ok(draft.includes(labels.approvalRequired));
    assert.ok(draft.includes(labels.approvalReview));
    const approved = renderPanel('a'.repeat(32), labels, { ...state, approved: true });
    assert.ok(approved.includes(labels.approvalGranted));
    assert.ok(approved.includes(labels.approvalRevoke));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, approved: true, trusted: false }).includes(labels.approvalGranted));
  }
  assert.equal(panelAction({ action: 'approve-plan' }), 'approve-plan');
  assert.equal(panelAction({ action: 'revoke-plan' }), 'revoke-plan');
  assert.equal(panelAction({ action: 'approve-plan', hash: plan.sha256 }), undefined);
  assert.equal(panelAction({ action: 'run' }), undefined);
});
