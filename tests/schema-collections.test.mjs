import assert from 'node:assert/strict';
import test from 'node:test';
import { assertRootSchema, compileRootSchema } from '../packages/core/src/schema-assertion.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const check = (schema, json, dialect = '3.1', exact = true) =>
  assertRootSchema(compileRootSchema(schema, dialect, exact), json).verdict;

test('structural enum and const use exact typed identity, ignoring only object key order', () => {
  for (const dialect of ['3.0', '3.1']) {
    const schema = { enum: [{ x: [1, null], y: false }, [], {}] };
    for (const json of ['{"y":false,"x":[1.0,null]}', '[]', '{}']) assert.equal(check(schema, json, dialect), 'PASS');
    for (const json of ['{"x":[null,1],"y":false}', '{"x":[1,null],"y":0}', '{"x":[1.000000000000001,null],"y":false}', '[1]'])
      assert.equal(check(schema, json, dialect), 'FAIL');
    assert.equal(check({ enum: [{ x: 1, y: 2 }, { y: 2, x: 1 }] }, '{}', dialect), 'UNSUPPORTED');
    assert.equal(check({ enum: [{ x: 1 }] }, '{"x":1}', dialect, false), 'UNSUPPORTED');
  }
  assert.equal(check({ const: { a: [] } }, '{"a":[]}'), 'PASS');
  assert.equal(check({ const: { a: [] } }, '{"a":{} }'), 'FAIL');
  assert.equal(check({ const: [1] }, '[1]', '3.0'), 'UNSUPPORTED');
  assert.equal(check({ const: { a: 1.1 } }, '{}'), 'UNSUPPORTED');
  const cycle = {}; cycle.self = cycle;
  assert.equal(check({ const: cycle }, '{}'), 'UNSUPPORTED');
  assert.equal(check({ const: Array(2) }, '[]'), 'UNSUPPORTED');
  assert.equal(check({ const: Array.from({length: 64}, () => 'x'.repeat(1024)) }, '[]'), 'UNSUPPORTED');
  assert.equal(check({ const: {} }, '{"x":1,"x":2}'), 'INCONCLUSIVE');
});

test('uniqueItems uses structural exact equality with bounded transient identities', () => {
  for (const dialect of ['3.0', '3.1']) {
    const schema = { type: 'array', uniqueItems: true };
    for (const json of ['[]', '[1,"1",true,null]', '[9007199254740993,9007199254740992]', '[[1,2],[2,1]]'])
      assert.equal(check(schema, json, dialect), 'PASS');
    for (const json of ['[1,1.0]', '[-0,0e2]', '[{"x":1,"y":[]},{"y":[],"x":1e0}]', '[[1],[1.0]]'])
      assert.equal(check(schema, json, dialect), 'FAIL');
    assert.equal(check({ type: 'array', uniqueItems: false }, '[1,1]', dialect), 'PASS');
    assert.equal(check({ type: 'array', uniqueItems: 'true' }, '[]', dialect), 'UNSUPPORTED');
    assert.equal(check(schema, '[1e99999]'), 'INCONCLUSIVE');
  }
  assert.equal(check({ not: { type: 'array', uniqueItems: true } }, '[1e99999]'), 'INCONCLUSIVE');
});

test('prefixItems applies positional schemas and items validates only the remaining tail', () => {
  const tuple = { type: 'array', prefixItems: [{ type: 'string' }, { type: 'integer' }], items: false };
  for (const json of ['[]','["id"]','["id",2]']) assert.equal(check(tuple,json), 'PASS');
  for (const json of ['[2]','["id","2"]','["id",2,3]']) assert.equal(check(tuple,json), 'FAIL');
  assert.equal(check({ ...tuple, items: { type: 'boolean' } }, '["id",2,true]'), 'PASS');
  assert.equal(check({ ...tuple, items: { type: 'boolean' } }, '["id",2,1]'), 'FAIL');
  assert.equal(check(tuple, '[]', '3.0'), 'UNSUPPORTED');
  assert.equal(check({ type: 'array', prefixItems: [] }, '[]'), 'UNSUPPORTED');
  assert.equal(check({ type: 'array', prefixItems: [{ pattern: 'x' }] }, '[]'), 'UNSUPPORTED');
});

test('contains counts matching items with explicit minimum and maximum', () => {
  const schema = { type: 'array', contains: { type: 'integer' }, minContains: 2, maxContains: 3 };
  assert.equal(check(schema, '[1,"2",3]'), 'PASS');
  assert.equal(check(schema, '[1,"2"]'), 'FAIL');
  assert.equal(check(schema, '[1,2,3,4]'), 'FAIL');
  assert.equal(check({ type: 'array', contains: true }, '[]'), 'FAIL');
  assert.equal(check({ type: 'array', contains: false, minContains: 0 }, '[]'), 'PASS');
  assert.equal(check({ type: 'array', contains: false, minContains: 0 }, '[1]'), 'PASS');
  assert.equal(check({ type: 'array', contains: { type: 'integer' }, minContains: 0, maxContains: 0 }, '[1]'), 'FAIL');
  assert.equal(check({ type: 'array', minContains: 0 }, '[]'), 'UNSUPPORTED');
  assert.equal(check({ ...schema, minContains: -1 }, '[]'), 'UNSUPPORTED');
  assert.equal(check(schema, '[]', '3.0'), 'UNSUPPORTED');
  assert.equal(check({ type: 'array', contains: { type: 'string', format: 'time' } }, '["23:59:60Z"]'), 'INCONCLUSIVE');
});

test('dependentRequired and propertyNames work together on present keys without exposing names', () => {
  const schema = { type: 'object', dependentRequired: { a: ['b'] }, propertyNames: { type: 'string', maxLength: 1 } };
  for (const json of ['{}','{"b":1}','{"a":null,"b":null}','{"😀":1}']) assert.equal(check(schema,json), 'PASS');
  for (const json of ['{"a":null}','{"ab":1}']) assert.equal(check(schema,json), 'FAIL');
  assert.equal(check({ type: 'object', propertyNames: { enum: ['x'] } }, '{"y":1}'), 'FAIL');
  assert.equal(check(schema, '{}', '3.0'), 'UNSUPPORTED');
  assert.equal(check({ type: 'object', dependentRequired: { a: ['b','b'] } }, '{}'), 'UNSUPPORTED');
  assert.equal(check({ type: 'object', propertyNames: { pattern: 'x' } }, '{}'), 'UNSUPPORTED');
});

test('real HTTP collection validates tuples, contains, uniqueness and dependent keys', async (t) => {
  for (const mode of ['good','regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const order = { type: 'object', dependentRequired: { id: ['sku','quantity'] },
      propertyNames: { enum: ['id','sku','quantity'] },
      properties: { quantity: { const: 1 } } };
    const schema = { type: 'object', required: ['orders'], properties: {
      orders: { type: 'array', uniqueItems: true, prefixItems: [order], items: order,
        contains: { const: { id: 'synthetic-1', sku: 'fixture-only', quantity: 1 } },
        minContains: 1, maxContains: 1 },
    } };
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/collection': { get: { responses: { 200: { content: { 'application/json': { schema } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, availableRequestPreviews(inventory, environment)[0], Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
  }
});
