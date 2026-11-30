import assert from 'node:assert/strict';
import test from 'node:test';
import { assertRootSchema, compileRootSchema } from '../packages/core/src/schema-assertion.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const check = (schema, json, dialect = '3.1') => assertRootSchema(compileRootSchema(schema, dialect), json).verdict;
const format = (name, value, dialect) => check({ type: 'string', format: name }, JSON.stringify(value), dialect);

test('dependent schemas evaluate the complete object only when the triggering property exists', () => {
  const schema = { type: 'object', dependentSchemas: {
    a: { type: 'object', required: ['b'], properties: { b: { const: 'yes' } } },
    c: { type: 'object', required: ['d'], properties: { d: { type: 'integer', minimum: 2 } } },
  } };
  for (const json of ['{}', '{"b":"no"}', '{"a":null,"b":"yes"}', '{"c":false,"d":2.0}', '{"a":0,"b":"yes","c":1,"d":3}']) assert.equal(check(schema, json), 'PASS');
  for (const json of ['{"a":null}', '{"a":1,"b":"no"}', '{"c":null,"d":1.99999999999999999}', '{"a":1,"b":"yes","c":1}']) assert.equal(check(schema, json), 'FAIL');
  assert.equal(check(schema, '{}', '3.0'), 'UNSUPPORTED');
  assert.equal(check({ type: 'object', dependentSchemas: { x: false } }, '{"x":null}'), 'FAIL');
  assert.equal(check({ type: 'object', dependentSchemas: { x: false } }, '{}'), 'PASS');
});

test('dependent schema rejects malformed, oversized and unsupported inactive branches', () => {
  for (const schema of [
    { type: 'array', dependentSchemas: {} },
    { type: 'object', dependentSchemas: [] },
    { type: 'object', dependentSchemas: { x: { pattern: 'x' } } },
    { type: 'object', dependentSchemas: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [String(i), true])) },
  ]) assert.equal(check(schema, '{}'), 'UNSUPPORTED');
  const schema = { type: 'object', dependentSchemas: { t: { type: 'object', properties: { t: { type: 'string', format: 'time' } } } } };
  assert.equal(check(schema, '{"t":"23:59:60Z"}'), 'INCONCLUSIVE');
  assert.equal(check({ not: schema }, '{"t":"23:59:60Z"}'), 'INCONCLUSIVE');
  assert.equal(check({ type: ['object','null'], dependentSchemas: { t: false } }, 'null'), 'PASS');
});

test('JSON pointer formats validate syntax without resolving, decoding or traversing objects', () => {
  for (const dialect of ['3.0','3.1']) {
    for (const value of ['', '/', '/a~1b/~0', '/__proto__', '/😀', '/a\u0000b']) assert.equal(format('json-pointer', value, dialect), 'PASS');
    for (const value of ['#', '#/a', 'a', '/~', '/~2']) assert.equal(format('json-pointer', value, dialect), 'FAIL');
    for (const value of ['0','0#','1/foo','123/~0','0/']) assert.equal(format('relative-json-pointer', value, dialect), 'PASS');
    for (const value of ['','01','-1','1~','1##','1/x~2']) assert.equal(format('relative-json-pointer', value, dialect), 'FAIL');
    assert.equal(format('relative-json-pointer', '1+1/foo', dialect), 'INCONCLUSIVE');
  }
});

test('byte format checks base64 alphabet, grouping, padding and canonical trailing bits', () => {
  for (const dialect of ['3.0','3.1']) {
    for (const value of ['','Zg==','Zm8=','Zm9v','+/8=','AAAA']) assert.equal(format('byte', value, dialect), 'PASS');
    for (const value of ['Zg','Zg=','Z===','====','Zg==\n','-_8=','Zm=v',' Zg=']) assert.equal(format('byte', value, dialect), 'FAIL');
    for (const value of ['Zh==','Zm9=']) assert.equal(format('byte', value, dialect), 'INCONCLUSIVE');
    assert.equal(check({ not: { type: 'string', format: 'byte' } }, '"Zh=="', dialect), 'INCONCLUSIVE');
  }
});

test('HTTP fixture applies dependent schemas and retains no observed values or keys', async (t) => {
  for (const mode of ['good','regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const schema = { type: 'object', dependentSchemas: { sku: { type: 'object', required: ['quantity'], properties: { quantity: { const: 1 } } } }, required: ['sku'] };
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': { schema } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, availableRequestPreviews(inventory, environment)[0], Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
  }
});
