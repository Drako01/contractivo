import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { canonicalPlan, PLAN_TTL_MS } from '../packages/core/src/execution-plan.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';

function setup(origin, path = '/orders', method = 'GET', now = Date.now()) {
  const inventory = manualInventory([{ method, path }]);
  const environment = localEnvironment(origin);
  const preview = staticRequestPreview(inventory.operations[0], environment);
  const plan = createExecutionPlan('b'.repeat(32), inventory, environment, preview, now);
  return { inventory, environment, preview, plan };
}
const execute = (plan, signal = new AbortController().signal) => executeLocalPlan(plan, signal);
const rehash = (plan) => ({ ...plan, sha256: createHash('sha256').update(canonicalPlan(plan)).digest('hex') });

test('real shop fixture returns metadata without raw response body or contract verdict', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const { plan } = setup(fixture.origin);
  const result = await execute(plan);
  assert.equal(result.outcome, 'observed');
  assert.equal(result.status, 200);
  assert.ok(result.bytes > 0);
  assert.deepEqual(Object.keys(result).sort(), ['bytes', 'outcome', 'status']);
  assert.equal((await execute(setup(fixture.origin, '/missing').plan)).status, 404);
});

test('redirects are not followed, streaming bodies are bounded, encoded bodies are rejected', async (t) => {
  let hits = 0;
  const server = createServer((req, res) => {
    if (req.url === '/redirect') { res.writeHead(302, { location: '/target' }); res.end(); }
    else if (req.url === '/target') { hits++; res.end('unexpected'); }
    else if (req.url === '/encoded') { res.writeHead(200, { 'content-encoding': 'gzip' }); res.end('not decoded'); }
    else if (req.url === '/big') { res.writeHead(200); res.end(Buffer.alloc(1048577)); }
    else if (req.method === 'HEAD') { res.writeHead(200, { 'content-length': 2000000 }); res.end(); }
    else { /* intentionally wait for cancellation */ }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.deepEqual(await execute(setup(origin, '/redirect').plan), { outcome: 'redirect', status: 302, bytes: 0 });
  assert.equal(hits, 0);
  assert.deepEqual(await execute(setup(origin, '/big').plan), { outcome: 'responseLimit' });
  assert.deepEqual(await execute(setup(origin, '/encoded').plan), { outcome: 'encoding' });
  assert.deepEqual(await execute(setup(origin, '/head', 'HEAD').plan), { outcome: 'observed', status: 200, bytes: 0 });
  const controller = new AbortController();
  const pending = execute(setup(origin, '/slow').plan, controller.signal);
  controller.abort();
  assert.deepEqual(await pending, { outcome: 'cancelled' });
  const expiring = setup(origin, '/slow', 'GET', Date.now() - PLAN_TTL_MS + 500).plan;
  assert.deepEqual(await execute(expiring), { outcome: 'timeout' });
});

test('tampered, expired, external and ambiguous targets cannot reach transport', async () => {
  const { plan } = setup('http://127.0.0.1:8080');
  for (const candidate of [
    { ...plan, sha256: '0'.repeat(64) },
    rehash({ ...plan, expiresAt: plan.expiresAt + 1 }),
    rehash({ ...plan, baseUrl: 'http://example.invalid:80', request: { ...plan.request, url: 'http://example.invalid:80/orders' } }),
    rehash({ ...plan, request: { ...plan.request, url: plan.baseUrl + '/a/../orders' } }),
    rehash({ ...plan, request: { ...plan.request, method: 'POST' } }),
    rehash({ ...plan, request: { ...plan.request, bodyExpectation: 'arbitrary' } }),
    rehash({ ...plan, request: { ...plan.request, maxResponseBytes: 99999999 } }),
    setup(plan.baseUrl, '/orders', 'GET', Date.now() - PLAN_TTL_MS - 1).plan,
  ]) assert.deepEqual(await execute(candidate), { outcome: 'blocked' });
  const cancelled = new AbortController();
  cancelled.abort();
  assert.deepEqual(await execute(plan, cancelled.signal), { outcome: 'cancelled' });
});

test('localized panel shows execution only for approved plan and sanitized observations', () => {
  const { inventory, environment, preview, plan } = setup('http://127.0.0.1:8080');
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview, plan };
    assert.ok(!renderPanel('a'.repeat(32), labels, state).includes('id="run-plan"'));
    const html = renderPanel('a'.repeat(32), labels, { ...state, approved: true });
    assert.ok(html.includes('id="run-plan"'));
    const observation = { hash: plan.sha256, observation: { outcome: 'observed', status: 200, bytes: 10 } };
    const result = renderPanel('a'.repeat(32), labels, { ...state, observation });
    assert.ok(result.includes(labels.runNoVerdict));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, observation, trusted: false }).includes(labels.runNoVerdict));
  }
  assert.equal(panelAction({ action: 'run-plan' }), 'run-plan');
  assert.equal(panelAction({ action: 'run-plan', url: 'http://example.invalid' }), undefined);
});
