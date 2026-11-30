import assert from 'node:assert/strict';
import test from 'node:test';
import { assertPointer, pointerTokens } from '../packages/core/src/pointer-assertion.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { renderPanel, panelAction } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const check = (pointer, operator, json) => assertPointer({ pointer, operator }, json);
test('JSON Pointer decodes tokens, preserves null versus missing and checks types without coercion', () => {
  const json = '{"a/b":{"~key":[null,1.0,"1",false]},"":"root"}';
  assert.equal(check('/a~1b/~0key/0', 'null', json).verdict, 'PASS');
  assert.equal(check('/a~1b/~0key/0', 'exists', json).verdict, 'PASS');
  assert.equal(check('/a~1b/~0key/0', 'absent', json).verdict, 'FAIL');
  assert.equal(check('/a~1b/~0key/4', 'absent', json).verdict, 'PASS');
  assert.equal(check('/a~1b/~0key/1', 'integer', json).verdict, 'PASS');
  assert.equal(check('/a~1b/~0key/2', 'number', json).verdict, 'FAIL');
  assert.equal(check('/a~1b/~0key/3', 'boolean', json).verdict, 'PASS');
  assert.equal(check('', 'object', json).verdict, 'PASS');
  assert.equal(check('/', 'string', json).verdict, 'PASS');
  assert.equal(check('/x', 'null', json).verdict, 'FAIL');
  assert.equal(check('/x', 'absent', json).verdict, 'PASS');
  assert.equal(check('', 'integer', '1.00000000000000001').verdict, 'FAIL');
});
test('invalid pointers, ambiguous JSON, absent observation and invalid indices never yield PASS', () => {
  for (const pointer of ['#/a', 'a', '/~2', '/~', '/__proto__', '/constructor', '/prototype', '/a\n', '/' + 'x'.repeat(512), '/a'.repeat(33)]) {
    assert.equal(pointerTokens(pointer), undefined);
    assert.equal(check(pointer, 'absent', '{}').verdict, 'UNSUPPORTED');
  }
  for (const pointer of ['/01', '/-', '/-1', '/99999999999999999']) assert.equal(check(pointer, 'absent', '[]').verdict, 'UNSUPPORTED');
  assert.equal(check('/a', 'absent', undefined).verdict, 'INCONCLUSIVE');
  assert.equal(check('/a', 'absent', '{"a":1,"a":2}').reason, 'ambiguousJson');
  assert.equal(check('/a', 'absent', '{').reason, 'invalidJson');
  assert.equal(assertPointer(undefined, '{}').verdict, 'SKIP');
});
test('explicit pointer expectations bind consent and render in all locales', () => {
  const inventory = manualInventory([{ method: 'GET', path: '/health' }]);
  const environment = localEnvironment('http://127.0.0.1:8080');
  const preview = staticRequestPreview(inventory.operations[0], environment);
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'], true); sessions.select('one'); sessions.inventory = inventory; sessions.environment = environment;
  sessions.preview = preview;
  const original = sessions.buildPlan(1000);
  assert.ok(sessions.approve(original, 1000));
  const explicit = { ...preview, pointerExpectation: { pointer: '/<synthetic>', operator: 'exists' } };
  sessions.preview = explicit;
  assert.equal(sessions.isApproved(1000), false);
  const plan = sessions.buildPlan(1000);
  assert.notEqual(plan.sha256, original.sha256);
  assert.ok(Object.isFrozen(plan.request.pointerExpectation));
  assert.ok(!isCurrentPlan(plan, plan.projectId, inventory, environment, preview, 1000));
  assert.throws(() => createExecutionPlan(plan.projectId, inventory, environment,
    { ...preview, pointerExpectation: { pointer: '#/x', operator: 'exists' } }, 1000), /STALE_REQUEST_PREVIEW/);
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview: explicit, plan };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.pointerConfigure));
    assert.ok(html.includes('&lt;synthetic&gt;'));
    assert.ok(!html.includes('/<synthetic>'));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.pointerConfigure));
  }
  assert.equal(panelAction({ action: 'configure-pointer' }), 'configure-pointer');
  assert.equal(panelAction({ action: 'configure-pointer', pointer: '/forged' }), undefined);
});
test('real HTTP fixtures support manual pointer type assertions without retaining data', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = manualInventory([{ method: 'GET', path: '/orders/synthetic-1' }]);
    const environment = localEnvironment(fixture.origin);
    const preview = { ...staticRequestPreview(inventory.operations[0], environment),
      pointerExpectation: { pointer: '/quantity', operator: 'integer' } };
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.pointer.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.equal(result.assertion.verdict, 'SKIP');
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
    assert.ok(!JSON.stringify(result.pointer).includes('quantity'));
    for (const locale of ['en', 'es-AR', 'pt-BR']) {
      const labels = labelsFor(locale);
      const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview,
        observation: { hash: plan.sha256, ...result } };
      assert.ok(renderPanel('a'.repeat(32), labels, state).includes(labels.pointerScope));
    }
  }
});
