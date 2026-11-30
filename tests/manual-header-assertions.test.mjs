import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { assertManualHeaders, isHeaderExpectations, validHeaderExpectation } from '../packages/core/src/manual-header-assertion.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { renderPanel, panelAction } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const observed = { outcome: 'observed', status: 200, bytes: 1 };
const eq = { name: 'cache-control', operator: 'equals', value: 'no-store' };
const media = { name: 'content-type', operator: 'mediaType', value: 'application/json' };
const absent = { name: 'vary', operator: 'absent' };
const present = { name: 'content-language', operator: 'exists' };
const check = (expectation, values, observation = observed) =>
  assertManualHeaders([expectation], observation, values)[0];

test('manual header policy rejects sensitive names, invalid literals and malformed lists', () => {
  for (const name of ['authorization', 'cookie', 'set-cookie', 'x-api-key', 'location', 'www-authenticate', 'Cache-Control']) {
    assert.equal(validHeaderExpectation({ name, operator: 'exists' }), false);
  }
  for (const value of [
    { ...eq, value: 'a\r\nb' }, { ...eq, value: 'x'.repeat(257) },
    { ...eq, value: ' x' }, { ...eq, extra: true }, { ...absent, value: 'secret' },
    { ...media, name: 'vary' }, { ...media, value: 'application/*' },
  ]) assert.equal(validHeaderExpectation(value), false);
  for (const value of [[], Array(1), [eq, eq], [eq, undefined], [eq, media, absent, present, { name: 'allow', operator: 'exists' }]]) {
    assert.equal(isHeaderExpectations(value), false);
  }
  assert.equal(isHeaderExpectations([eq, media, absent, present]), true);
  assert.equal(isHeaderExpectations(undefined), true);
});

test('manual header operators distinguish missing, repeated, unobserved and exact values', () => {
  const values = new Map([['cache-control', ['no-store']], ['content-type', ['Application/JSON; charset=utf-8']], ['content-language', ['en']]]);
  for (const item of [eq, media, absent, present]) assert.equal(check(item, values).verdict, 'PASS');
  assert.equal(check(eq, new Map()).verdict, 'FAIL');
  assert.equal(check(eq, new Map([['cache-control', ['No-Store']]])).verdict, 'FAIL');
  assert.equal(check(eq, new Map([['cache-control', ['no-store', 'no-store']]])).verdict, 'INCONCLUSIVE');
  assert.equal(check(media, new Map([['content-type', ['application/json, text/plain']]])).verdict, 'INCONCLUSIVE');
  assert.equal(check(absent, undefined).verdict, 'INCONCLUSIVE');
  assert.equal(check(present, new Map()).verdict, 'FAIL');
  assert.equal(check(absent, new Map([['vary', ['Accept']]])).verdict, 'FAIL');
  assert.equal(check(eq, values, { outcome: 'redirect', status: 302, bytes: 0 }).verdict, 'INCONCLUSIVE');
  assert.equal(check(eq, undefined, { outcome: 'blocked' }).verdict, 'BLOCKED');
  assert.equal(check(eq, undefined, { outcome: 'cancelled' }).verdict, 'CANCELLED');
  assert.equal(check(eq, new Map([['cache-control', ['private-canary']]])).verdict, 'FAIL');
  assert.ok(!JSON.stringify(check(eq, new Map([['cache-control', ['private-canary']]]))).includes('private-canary'));
});

test('real HTTP header assertions are reviewed, immutable, independently localized and redacted', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const inventory = manualInventory([{ method: 'GET', path: '/orders' }]);
  const environment = localEnvironment(fixture.origin);
  const preview = { ...staticRequestPreview(inventory.operations[0], environment), headerExpectations: [eq, media, absent, present] };
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'], true); sessions.select('one'); sessions.inventory = inventory; sessions.environment = environment;
  sessions.preview = preview;
  const now = Date.now();
  const plan = sessions.buildPlan(now);
  assert.ok(sessions.approve(plan, now));
  assert.ok(Object.isFrozen(plan.request.headerExpectations[0]));
  const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
  assert.deepEqual(result.manualHeaders.map((item) => item.verdict), ['PASS', 'PASS', 'PASS', 'FAIL']);
  assert.ok(!JSON.stringify(result).includes('no-store'));
  assert.ok(!JSON.stringify(result).includes('charset'));
  assert.ok(!JSON.stringify(result).includes('fixture-only'));
  const changed = { ...preview, headerExpectations: [{ ...eq, value: 'private' }] };
  sessions.preview = changed;
  assert.equal(sessions.isApproved(now), false);
  assert.notEqual(sessions.buildPlan(now).sha256, plan.sha256);
  const tampered = { ...plan, request: { ...plan.request, headerExpectations: changed.headerExpectations } };
  const blocked = await executeDeclaredAssertions(inventory, tampered, new AbortController().signal);
  assert.equal(blocked.observation.outcome, 'blocked');
  assert.equal(blocked.manualHeaders[0].verdict, 'BLOCKED');
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview, plan, observation: { hash: plan.sha256, ...result } };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.manualHeadersConfigure));
    assert.ok(html.includes(labels.manualHeadersMatched));
    assert.ok(html.includes(labels.manualHeadersMismatch));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.manualHeadersScope));
  }
  assert.equal(panelAction({ action: 'configure-headers' }), 'configure-headers');
  assert.equal(panelAction({ action: 'configure-headers', value: 'forged' }), undefined);
});

test('real repeated headers remain inconclusive and unrelated cookie values never escape', async (t) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'cache-control': ['no-store', 'private-canary'], 'set-cookie': 'secret=private-canary', 'content-type': 'application/json' });
    res.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const inventory = manualInventory([{ method: 'GET', path: '/' }]);
  const environment = localEnvironment('http://127.0.0.1:' + server.address().port);
  const preview = { ...staticRequestPreview(inventory.operations[0], environment), headerExpectations: [eq] };
  const plan = createExecutionPlan('a'.repeat(32), inventory, environment, preview, Date.now());
  const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
  assert.equal(result.manualHeaders[0].verdict, 'INCONCLUSIVE');
  assert.ok(!JSON.stringify(result).includes('private-canary'));
  assert.ok(!JSON.stringify(result).includes('set-cookie'));
});
