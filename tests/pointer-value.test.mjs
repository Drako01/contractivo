import assert from 'node:assert/strict';
import test from 'node:test';
import { assertPointer, isPointerExpectation } from '../packages/core/src/pointer-assertion.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { staticRequestPreview, MAX_POINTER_EXPECTATIONS, validRequestPointerExpectations } from '../packages/core/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { createExecutionPlan, isCurrentPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const check = (operator, operand, json, pointer = '') => assertPointer({ pointer, operator, operand }, json);
test('scalar equality preserves type, exact decimals, escaped strings and absence', () => {
  for (const [operand, json, verdict] of [
    ['1', '1.0', 'PASS'], ['1', '1.00000000000000001', 'FAIL'], ['1', '"1"', 'FAIL'],
    ['9007199254740993', '9007199254740993.0', 'PASS'], ['9007199254740993', '9007199254740992', 'FAIL'],
    ['0.1', '1e-1', 'PASS'], ['false', '0', 'FAIL'], ['false', 'false', 'PASS'],
    ['null', 'null', 'PASS'], ['"a"', '"\u0061"', 'PASS'], ['""', '""', 'PASS'],
  ]) assert.equal(check('equals', operand, json).verdict, verdict);
  assert.equal(check('equals', 'null', '{}', '/missing').verdict, 'FAIL');
  assert.equal(check('equals', '1', '{"x":1,"x":2}', '/x').reason, 'ambiguousJson');
  assert.equal(check('equals', '1', '1e99999').verdict, 'INCONCLUSIVE');
});
test('inclusive range and Unicode string length reject coercion and malformed bounds', () => {
  for (const [operator, operand, json, verdict] of [
    ['range', '[-1,2]', '-1.0', 'PASS'], ['range', '[-1,2]', '2.000000000000001', 'FAIL'],
    ['range', '[0,2]', '0.5', 'PASS'], ['range', '[0,2]', '"1"', 'FAIL'],
    ['length', '[2,2]', '"a😀"', 'PASS'], ['length', '[2,2]', '"a"', 'FAIL'],
    ['length', '[0,0]', '""', 'PASS'], ['length', '[0,2]', '[]', 'FAIL'],
  ]) assert.equal(check(operator, operand, json).verdict, verdict);
  for (const [operator, operand] of [['equals', '{"x":1,"x":2}'], ['contains', 'NaN'], ['equals', 'NaN'],
    ['equals', '"'+ 'x'.repeat(1025)+'"'], ['range', '[2,1]'], ['range', '[0,"1.5"]'],
    ['range', '[0,1e99999]'], ['range', '[0,2,3]'], ['length', '[-1,1]']]) {
    assert.equal(check(operator, operand, '0').verdict, 'UNSUPPORTED');
  }
  assert.equal(isPointerExpectation({ pointer: '', operator: 'exists', operand: '1' }), false);
  assert.equal(isPointerExpectation({ pointer: '', operator: 'equals' }), false);
});
test('operand changes invalidate consent and render escaped reviewed values in all locales', () => {
  const inventory = manualInventory([{ method: 'GET', path: '/health' }]);
  const environment = localEnvironment('http://127.0.0.1:8080');
  const preview = staticRequestPreview(inventory.operations[0], environment);
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'], true); sessions.select('one'); sessions.inventory = inventory; sessions.environment = environment;
  const first = { ...preview, pointerExpectation: { pointer: '/sku', operator: 'equals', operand: '"<synthetic>"' } };
  sessions.preview = first;
  const original = sessions.buildPlan(1000);
  assert.ok(sessions.approve(original, 1000));
  const next = { ...first, pointerExpectation: { ...first.pointerExpectation, operand: '"other"' } };
  sessions.preview = next;
  assert.equal(sessions.isApproved(1000), false);
  assert.notEqual(sessions.buildPlan(1000).sha256, original.sha256);
  assert.ok(!isCurrentPlan(original, original.projectId, inventory, environment, next, 1000));
  assert.equal(original.request.pointerExpectation.operand, '"<synthetic>"');
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview: first, plan: original };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.pointer_equals));
    assert.ok(html.includes('&lt;synthetic&gt;'));
    assert.ok(!html.includes('<synthetic>'));
  }
});
test('real HTTP fixture evaluates equality and range without exposing observed values', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = manualInventory([{ method: 'GET', path: '/orders/synthetic-1' }]);
    const environment = localEnvironment(fixture.origin);
    for (const [pointer, operator, operand, verdict] of [
      ['/quantity', 'equals', '1.0', mode === 'good' ? 'PASS' : 'FAIL'],
      ['/quantity', 'range', '[0,2]', mode === 'good' ? 'PASS' : 'FAIL'],
      ['/sku', 'length', '[12,12]', 'PASS'],
    ]) {
      const preview = { ...staticRequestPreview(inventory.operations[0], environment), pointerExpectation: { pointer, operator, operand } };
      const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
      const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
      assert.equal(result.pointer.verdict, verdict);
      assert.ok(!JSON.stringify(result).includes('fixture-only'));
      assert.ok(!JSON.stringify(result.pointer).includes(pointer));
    }
  }
});

test('structural equality and array membership preserve exact types and nested semantics', () => {
  for (const [operator, operand, json, verdict] of [
    ['equals', '{"a":[1,null],"b":false}', '{"b":false,"a":[1.0,null]}', 'PASS'],
    ['equals', '[1,2]', '[2,1]', 'FAIL'],
    ['equals', '{"a":1}', '{"a":1,"b":2}', 'FAIL'],
    ['equals', '{"a":null}', '{}', 'FAIL'],
    ['equals', '{"n":9007199254740993}', '{"n":9007199254740992}', 'FAIL'],
    ['equals', '[]', '[]', 'PASS'],
    ['contains', '{"x":1}', '[{"x":1.0},{"x":2}]', 'PASS'],
    ['contains', '{"x":1}', '[{"x":1,"y":2}]', 'FAIL'],
    ['contains', '[1,2]', '[[1,2],[3]]', 'PASS'],
    ['contains', 'null', '[false,0,null]', 'PASS'],
    ['contains', '1', '["1",true]', 'FAIL'],
    ['contains', '1', '{"x":1}', 'FAIL'],
    ['contains', '1', '[]', 'FAIL'],
  ]) assert.equal(check(operator, operand, json).verdict, verdict);
  assert.equal(check('contains', '1', '[1,1e99999]').verdict, 'INCONCLUSIVE');
  assert.equal(check('equals', '{}', '{"x":1,"x":2}').reason, 'ambiguousJson');
  assert.equal(check('contains', 'null', '{}', '/missing').verdict, 'FAIL');
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    assert.ok(labelsFor(locale).pointer_contains);
  }
});

test('real HTTP collection membership and structural equality do not retain observed values', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const environment = localEnvironment(fixture.origin);
    for (const [path, pointer, operator, operand, verdict] of [
      ['/orders', '/orders', 'contains', '{"quantity":1,"sku":"fixture-only","id":"synthetic-1"}', 'PASS'],
      ['/orders', '/orders', 'contains', '{"quantity":2}', 'FAIL'],
      ['/orders/synthetic-1', '', 'equals', '{"quantity":1,"sku":"fixture-only","id":"synthetic-1"}', mode === 'good' ? 'PASS' : 'FAIL'],
    ]) {
      const inventory = manualInventory([{ method: 'GET', path }]);
      const preview = { ...staticRequestPreview(inventory.operations[0], environment), pointerExpectation: { pointer, operator, operand } };
      const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
      const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
      assert.equal(result.pointer.verdict, verdict);
      assert.ok(!JSON.stringify(result).includes('fixture-only'));
    }
  }
});

test('uniqueBy compares scalar keys without coercion or decimal rounding', () => {
  for (const [operand, json, verdict] of [
    ['/id', '[{"id":1},{"id":1.0}]', 'FAIL'],
    ['/id', '[{"id":1},{"id":"1"}]', 'PASS'],
    ['/id', '[{"id":9007199254740993},{"id":9007199254740992}]', 'PASS'],
    ['', '[1e2,100.0]', 'FAIL'],
    ['', '[-0,0e10]', 'FAIL'],
    ['', '[-100,-1e2]', 'FAIL'],
    ['', '[null,false,0,"0","null"]', 'PASS'],
    ['', '[null,null]', 'FAIL'],
    ['', '["a","a"]', 'FAIL'],
    ['/a~1b/0', '[{"a/b":[1]},{"a/b":[2]}]', 'PASS'],
    ['/id', '[{"id":1},{}]', 'FAIL'],
    ['/id', '[{"id":{}}]', 'FAIL'],
    ['', '[[]]', 'FAIL'],
    ['/id', '[]', 'PASS'],
    ['/id', '{}', 'FAIL'],
    ['/01', '[[1]]', 'FAIL'],
  ]) assert.equal(check('uniqueBy', operand, json).verdict, verdict);
  for (const operand of ['id', '/a~2', '/constructor', '/__proto__', '/prototype', '/' + 'a'.repeat(512)]) {
    assert.equal(check('uniqueBy', operand, '[]').verdict, 'UNSUPPORTED');
  }
  assert.equal(check('uniqueBy', '', '[1e99999]').verdict, 'INCONCLUSIVE');
  assert.equal(check('uniqueBy', '/id', '[{"id":1,"id":2}]').reason, 'ambiguousJson');
  assert.equal(check('uniqueBy', '/id', '{}', '/missing').verdict, 'FAIL');
});

test('uniqueBy is reviewed and checked against a real good/regressed HTTP collection', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = manualInventory([{ method: 'GET', path: '/orders/collection' }]);
    const environment = localEnvironment(fixture.origin);
    const preview = { ...staticRequestPreview(inventory.operations[0], environment), pointerExpectation: { pointer: '/orders', operator: 'uniqueBy', operand: '/id' } };
    const sessions = new ProjectSessions();
    sessions.reconcile(['one'], true); sessions.select('one'); sessions.inventory = inventory; sessions.environment = environment;
    sessions.preview = preview;
    const now = Date.now();
    const plan = sessions.buildPlan(now);
    assert.ok(sessions.approve(plan, now));
    sessions.preview = { ...preview, pointerExpectation: { ...preview.pointerExpectation, operand: '/sku' } };
    assert.equal(sessions.isApproved(now), false);
    assert.notEqual(sessions.buildPlan(now).sha256, plan.sha256);
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.pointer.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result).includes('synthetic-1'));
    for (const locale of ['en', 'es-AR', 'pt-BR']) {
      const labels = labelsFor(locale);
      assert.ok(labels.pointerUniquePrompt);
      assert.ok(renderPanel('a'.repeat(32), labels, { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview, plan }).includes(labels.pointer_uniqueBy));
    }
  }
});

test('ordered multiple expectations are bounded, immutable and bound to consent', () => {
  const inventory = manualInventory([{ method: 'GET', path: '/health' }]);
  const environment = localEnvironment('http://127.0.0.1:8080');
  const base = staticRequestPreview(inventory.operations[0], environment);
  const list = [{ pointer: '/a', operator: 'exists' }, { pointer: '/b', operator: 'equals', operand: '1' }];
  const preview = { ...base, pointerExpectations: list };
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'], true); sessions.select('one'); sessions.inventory = inventory; sessions.environment = environment;
  sessions.preview = preview;
  const plan = sessions.buildPlan(1000);
  assert.ok(sessions.approve(plan, 1000));
  assert.ok(Object.isFrozen(plan.request.pointerExpectations));
  assert.ok(Object.isFrozen(plan.request.pointerExpectations[0]));
  sessions.preview = { ...base, pointerExpectations: [...list].reverse() };
  assert.equal(sessions.isApproved(1000), false);
  assert.notEqual(sessions.buildPlan(1000).sha256, plan.sha256);
  list[1].operand = '2';
  assert.equal(plan.request.pointerExpectations[1].operand, '1');
  for (const invalid of [
    { ...base, pointerExpectations: [] }, { ...base, pointerExpectations: Array(MAX_POINTER_EXPECTATIONS + 1).fill(list[0]) },
    { ...base, pointerExpectations: [list[0], list[0]] }, { ...base, pointerExpectations: Array(1) },
    { ...base, pointerExpectations: [undefined] }, { ...base, pointerExpectations: [list[0]], pointerExpectation: list[1] },
  ]) {
    assert.equal(validRequestPointerExpectations(invalid), false);
    assert.throws(() => createExecutionPlan('c'.repeat(32), inventory, environment, invalid, 1000));
  }
});

test('one HTTP observation yields ordered individual results and a conservative summary', async (t) => {
  const fixture = await startShopFixture('regressed');
  t.after(() => fixture.close());
  const inventory = manualInventory([{ method: 'GET', path: '/orders/synthetic-1' }]);
  const environment = localEnvironment(fixture.origin);
  const preview = { ...staticRequestPreview(inventory.operations[0], environment), pointerExpectations: [
    { pointer: '/id', operator: 'exists' },
    { pointer: '/quantity', operator: 'equals', operand: '1' },
    { pointer: '/sku', operator: 'string' },
  ] };
  const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
  assert.equal(plan.request.requestCount, 1);
  const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
  assert.deepEqual(result.pointers.map((item) => item.verdict), ['PASS', 'FAIL', 'PASS']);
  assert.equal(result.pointer.verdict, 'FAIL');
  assert.ok(Object.isFrozen(result.pointers));
  assert.ok(!JSON.stringify(result).includes('fixture-only'));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const html = renderPanel('a'.repeat(32), labels, { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview, plan, observation: { hash: plan.sha256, ...result } });
    assert.ok(html.includes(labels.pointer_exists));
    assert.ok(html.includes(labels.pointer_equals));
    assert.ok(html.includes(labels.pointer_string));
    assert.ok(html.includes('FAIL'));
  }
  const tampered = { ...plan, request: { ...plan.request, pointerExpectations: [...plan.request.pointerExpectations].reverse() } };
  const blocked = await executeDeclaredAssertions(inventory, tampered, new AbortController().signal);
  assert.equal(blocked.observation.outcome, 'blocked');
  assert.deepEqual(blocked.pointers.map((item) => item.verdict), ['BLOCKED', 'BLOCKED', 'BLOCKED']);
});

test('exact decimal ranges and collection cardinality are bounded and type strict', () => {
  for (const [operator, operand, json, verdict] of [
    ['range', '[0.1,0.3]', '0.3', 'PASS'],
    ['range', '[0.1,0.3]', '0.3000000000000000001', 'FAIL'],
    ['range', '[9007199254740993,9007199254740994]', '9007199254740993.0', 'PASS'],
    ['range', '[-2.5,-1e0]', '-1.5', 'PASS'],
    ['range', '[1e-30,2e-30]', '1.5e-30', 'PASS'],
    ['range', '[0,1]', '"0.5"', 'FAIL'],
    ['count', '[2,2]', '[1,null]', 'PASS'],
    ['count', '[2,2]', '{"a":1,"b":null}', 'PASS'],
    ['count', '[0,0]', '{}', 'PASS'],
    ['count', '[0,0]', '[]', 'PASS'],
    ['count', '[1,1]', '"a"', 'FAIL'],
    ['count', '[1,1]', '[1,2]', 'FAIL'],
    ['range', '[2.1,2.0]', '2', 'UNSUPPORTED'],
    ['count', '[-1,2]', '[]', 'UNSUPPORTED'],
    ['count', '[0,1.5]', '[]', 'UNSUPPORTED'],
  ]) assert.equal(check(operator, operand, json).verdict, verdict);
  assert.equal(check('count', '[1,1]', '{"a":1,"a":2}').verdict, 'INCONCLUSIVE');
});

test('real fixture evaluates decimal range and collection count in one reviewed request', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const inventory = manualInventory([{ method: 'GET', path: '/orders/collection' }]);
  const environment = localEnvironment(fixture.origin);
  const preview = { ...staticRequestPreview(inventory.operations[0], environment), pointerExpectations: [
    { pointer: '/orders', operator: 'count', operand: '[2,2]' },
    { pointer: '/orders/0/quantity', operator: 'range', operand: '[0.99,1.01]' },
  ] };
  const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
  const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
  assert.deepEqual(result.pointers.map((item) => item.verdict), ['PASS', 'PASS']);
  assert.equal(result.pointer.verdict, 'PASS');
  assert.ok(!JSON.stringify(result).includes('fixture-only'));
});
