import assert from 'node:assert/strict';
import test from 'node:test';
import { assertRootSchema, compileRootSchema } from '../packages/core/src/schema-assertion.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const order = { type: 'object', required: ['id', 'quantity'], additionalProperties: false,
  properties: { id: { type: 'string' }, sku: { type: 'string' }, quantity: { type: 'integer' } } };
const schema = { type: 'object', required: ['orders'], additionalProperties: false,
  properties: { orders: { type: 'array', items: order } } };
const check = (rule, json, dialect = '3.1') => assertRootSchema(compileRootSchema(rule, dialect), json);

test('nested properties, required fields, array items and additional properties are independent constraints', () => {
  assert.equal(check(schema, '{"orders":[{"id":"a","quantity":1}]}').verdict, 'PASS');
  assert.equal(check(schema, '{"orders":[]}').verdict, 'PASS');
  for (const json of ['{}', '{"orders":null}', '{"orders":[{"quantity":1}]}',
    '{"orders":[{"id":"a","quantity":"1"}]}', '{"orders":[{"id":"a","quantity":1.000000000000000001}]}',
    '{"orders":[{"id":"a","quantity":1,"unexpected":true}]}']) {
    assert.equal(check(schema, json).verdict, 'FAIL');
  }
  assert.equal(check(schema, '{"orders":[{"id":"a","quantity":1.2e1}]}').verdict, 'PASS');
  assert.equal(check({ type: 'object', required: ['x'] }, '{"x":null}').verdict, 'PASS');
  assert.equal(check({ type: 'object', properties: { x: { type: 'string', nullable: true } } }, '{"x":null}', '3.0').verdict, 'PASS');
});

test('unsupported descendants, ambiguous duplicate keys, structural limits and prototype names fail closed', () => {
  assert.equal(check({ type: 'object', properties: { x: { type: 'string', pattern: 'a' } } }, '{}').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'array', items: [{ type: 'string' }] }, '[]').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'object', additionalProperties: {} }, '{}').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'object', required: ['x','x'] }, '{}').verdict, 'UNSUPPORTED');
  assert.equal(check(schema, '{"orders":[],"\\u006frders":[]}').reason, 'ambiguousJson');
  assert.equal(check({ type: 'object', additionalProperties: false }, '{"__proto__":{}}').verdict, 'FAIL');
  assert.equal(check({ type: 'array' }, '['.repeat(66) + '0' + ']'.repeat(66)).reason, 'observationLimit');
  assert.equal(check({ type: 'array' }, '[' + '0,'.repeat(100000) + '0]').reason, 'observationLimit');
  let deep = { type: 'string' };
  for (let i = 0; i < 18; i++) deep = { type: 'array', items: deep };
  assert.equal(check(deep, '[]').verdict, 'UNSUPPORTED');
  assert.equal(check(schema, '{"orders":[}').reason, 'invalidJson');
});

test('synthetic good and regressed order API yields schema PASS and FAIL without retaining payload', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': { schema: order } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const preview = staticRequestPreview(inventory.operations[0], environment);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
  }
});
