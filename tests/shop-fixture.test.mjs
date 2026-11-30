import assert from 'node:assert/strict';
import test from 'node:test';
import { startShopFixture } from '../fixtures/shop/server.mjs';

test('explicit loopback fixture returns deterministic synthetic observations', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  assert.match(fixture.origin, /^http:\/\/127\.0\.0\.1:\d+$/u);
  const list = await fetch(fixture.origin + '/orders', { signal: AbortSignal.timeout(3000) });
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('x-contractivo-fixture'), 'synthetic');
  assert.equal(list.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.deepEqual(await list.json(), {
    orders: [{ id: 'synthetic-1', sku: 'fixture-only', quantity: 1 }],
  });
  const detail = await fetch(fixture.origin + '/orders/synthetic-1', { signal: AbortSignal.timeout(3000) });
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).quantity, 1);
});

test('regressed fixture exposes a type change without changing the status', async (t) => {
  const fixture = await startShopFixture('regressed');
  t.after(() => fixture.close());
  const result = await fetch(fixture.origin + '/orders/synthetic-1', { signal: AbortSignal.timeout(3000) });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).quantity, '1');
});

test('fixture refuses mutations and unknown resources', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const response = await fetch(fixture.origin + '/orders', {
    method: 'POST',
    body: '{}',
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  assert.deepEqual(await response.json(), { error: 'READ_ONLY_FIXTURE' });
  const missing = await fetch(fixture.origin + '/orders/unknown', { signal: AbortSignal.timeout(3000) });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'NOT_FOUND' });
});

test('fixture rejects unknown modes before listening and can close twice', async () => {
  await assert.rejects(startShopFixture('unknown'), /INVALID_FIXTURE_MODE/);
  const fixture = await startShopFixture();
  await fixture.close();
  await fixture.close();
});
