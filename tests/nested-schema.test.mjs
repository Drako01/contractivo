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

test('schema size constraints count Unicode code points, array elements and object properties', () => {
  for (const dialect of ['3.0', '3.1']) {
    const stringRule = { type: 'string', minLength: 2, maxLength: 2 };
    assert.equal(check(stringRule, '"😀a"', dialect).verdict, 'PASS');
    assert.equal(check(stringRule, '"\uD83D\uDE00"', dialect).verdict, 'FAIL');
    assert.equal(check(stringRule, '"e\u0301"', dialect).verdict, 'PASS');
    assert.equal(check(stringRule, '"abc"', dialect).verdict, 'FAIL');
    assert.equal(check({ type: 'array', minItems: 1, maxItems: 2 }, '[null,true]', dialect).verdict, 'PASS');
    assert.equal(check({ type: 'array', minItems: 1 }, '[]', dialect).verdict, 'FAIL');
    assert.equal(check({ type: 'object', maxProperties: 1 }, '{"a":1,"b":2}', dialect).verdict, 'FAIL');
    assert.equal(check({ type: 'object', minProperties: 1 }, '{"a":null}', dialect).verdict, 'PASS');
  }
  assert.equal(check({ type: ['string', 'null'], minLength: 2 }, 'null').verdict, 'PASS');
  assert.equal(check({ type: 'string', minLength: 3, maxLength: 1 }, '"ab"').verdict, 'FAIL');
  for (const invalid of [-1, 0.5, '1', null, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(check({ type: 'string', minLength: invalid }, '"a"').verdict, 'UNSUPPORTED');
  }
  assert.equal(check({ type: 'integer', minItems: 1 }, '1').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'object', properties: { x: { type: 'string', maxLength: 0 } } }, '{"x":"private-canary"}').verdict, 'FAIL');
});

test('real loopback fixture validates cardinality and nested string lengths without exposing values', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  for (const [minItems, verdict] of [[1, 'PASS'], [2, 'FAIL']]) {
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders': { get: { responses: { 200: { content: { 'application/json': { schema: {
        type: 'object', minProperties: 1, properties: { orders: { type: 'array', minItems,
          items: { type: 'object', properties: { id: { type: 'string', minLength: 1 } } } } },
      } } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const preview = staticRequestPreview(inventory.operations[0], environment);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, verdict);
    assert.ok(!JSON.stringify(result.schema).includes('synthetic-1'));
  }
});

test('numeric constraints distinguish dialects, exact observations and unsupported limits', () => {
  assert.equal(check({ type: 'number', minimum: 1, maximum: 2 }, '1.0000000000000000001').verdict, 'PASS');
  assert.equal(check({ type: 'number', minimum: 1 }, '0.9999999999999999999').verdict, 'FAIL');
  assert.equal(check({ type: 'number', maximum: 1 }, '1.0000000000000000001').verdict, 'FAIL');
  assert.equal(check({ type: 'number', minimum: -2, exclusiveMinimum: true }, '-2', '3.0').verdict, 'FAIL');
  assert.equal(check({ type: 'number', maximum: 2, exclusiveMaximum: true }, '2', '3.0').verdict, 'FAIL');
  assert.equal(check({ type: 'number', minimum: 1, exclusiveMinimum: 2 }, '2', '3.1').verdict, 'FAIL');
  assert.equal(check({ type: 'number', exclusiveMaximum: 2 }, '1.9999999999999999999').verdict, 'PASS');
  assert.equal(check({ type: 'number', multipleOf: 3 }, '-1.2e1').verdict, 'PASS');
  assert.equal(check({ type: 'number', multipleOf: 3 }, '3.0000000000000000001').verdict, 'FAIL');
  assert.equal(check({ type: 'number', multipleOf: 3 }, '0').verdict, 'PASS');
  assert.equal(check({ type: 'number', multipleOf: 0.1 }, '0.3').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'number', multipleOf: 0 }, '0').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'number', exclusiveMinimum: true }, '2', '3.1').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'number', exclusiveMinimum: 2 }, '3', '3.0').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: ['number', 'null'], minimum: 1 }, 'null').verdict, 'PASS');
  assert.equal(check({ type: 'number', minimum: 1 }, '1e10000').reason, 'observationLimit');
});

test('real fixture checks nested numeric constraints without retaining observations', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  for (const [minimum, verdict] of [[1, 'PASS'], [2, 'FAIL']]) {
    const quantity = { type: 'integer', minimum, multipleOf: 1 };
    const schema = { type: 'object', properties: { quantity } };
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': { schema } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const preview = staticRequestPreview(inventory.operations[0], environment);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, verdict);
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
  }
});

test('source rounding cannot create a false PASS for numeric or cardinality schema limits', () => {
  const source = (schema) => '{"openapi":"3.1.0","paths":{"/orders":{"get":{"responses":{"200":{"content":{"application/json":{"schema":' + schema + '}}}}}}}}';
  for (const declaration of ['{"type":"number","minimum":1.000000000000000001}',
    '{"type":"string","minLength":1.000000000000000001}']) {
    const inventory = importOpenApiJson(source(declaration), 'fixture.json');
    const rule = inventory.content[inventory.operations[0].id].responses[0].schemaRules[0].rule;
    assert.equal(rule.kind, 'unsupported');
  }
  const canonical = importOpenApiJson(source('{"type":"number","minimum":1}'), 'fixture.json');
  assert.equal(canonical.content[canonical.operations[0].id].responses[0].schemaRules[0].rule.kind, 'type');
});

test('typed additional properties validate only undeclared names in both dialects', () => {
  for (const dialect of ['3.0', '3.1']) {
    const map = { type: 'object', properties: { id: { type: 'string' } },
      required: ['id'], additionalProperties: { type: 'number', minimum: 1 } };
    assert.equal(check(map, '{"id":"a"}', dialect).verdict, 'PASS');
    assert.equal(check(map, '{"id":"a","extra":1,"__proto__":2}', dialect).verdict, 'PASS');
    assert.equal(check(map, '{"id":"a","extra":0.9999999999999999999}', dialect).verdict, 'FAIL');
    assert.equal(check(map, '{"id":"a","extra":"1"}', dialect).verdict, 'FAIL');
    assert.equal(check(map, '{"extra":1}', dialect).verdict, 'FAIL');
    assert.equal(check(map, '{"id":1}', dialect).verdict, 'FAIL');
    assert.equal(check(map, '{"id":"a","extra":1e10000}', dialect).reason, 'observationLimit');
    assert.equal(check({ type: 'object', additionalProperties: { type: 'string', pattern: 'a' } },
      '{}', dialect).verdict, 'UNSUPPORTED');
    assert.equal(check({ type: 'object', additionalProperties: { type: 'object',
      additionalProperties: { type: 'integer' } } }, '{"outer":{"inner":2}}', dialect).verdict, 'PASS');
    assert.equal(check({ type: 'object', additionalProperties: { type: 'object',
      additionalProperties: { type: 'integer' } } }, '{"outer":{"inner":2.5}}', dialect).verdict, 'FAIL');
  }
  let deep = { type: 'string' };
  for (let i = 0; i < 18; i++) deep = { type: 'object', additionalProperties: deep };
  assert.equal(check(deep, '{}').verdict, 'UNSUPPORTED');
});

test('real fixture validates typed undeclared properties without retaining names or values', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const schema = { type: 'object', properties: { id: { type: 'string' }, sku: { type: 'string' } },
      additionalProperties: { type: 'integer', minimum: 1 } };
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': { schema } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const preview = staticRequestPreview(inventory.operations[0], environment);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
  }
});

test('composition honors allOf, anyOf, exact oneOf and sibling constraints in both dialects', () => {
  for (const dialect of ['3.0', '3.1']) {
    const allOf = { allOf: [{ type: 'number', minimum: 1 }, { type: 'number', maximum: 2 }] };
    assert.equal(check(allOf, '1.5', dialect).verdict, 'PASS');
    assert.equal(check(allOf, '0.9999999999999999999', dialect).verdict, 'FAIL');
    assert.equal(check(allOf, '2.0000000000000000001', dialect).verdict, 'FAIL');
    const branches = [{ type: 'integer' }, { type: 'number' }];
    assert.equal(check({ anyOf: branches }, '1', dialect).verdict, 'PASS');
    assert.equal(check({ oneOf: branches }, '1', dialect).verdict, 'FAIL');
    assert.equal(check({ oneOf: branches }, '1.5', dialect).verdict, 'PASS');
    assert.equal(check({ oneOf: branches }, 'null', dialect).verdict, 'FAIL');
    assert.equal(check({ type: 'number', minimum: 2, anyOf: branches }, '1.5', dialect).verdict, 'FAIL');
    assert.equal(check({ anyOf: branches, allOf: [{ type: 'integer' }] }, '1.5', dialect).verdict, 'FAIL');
    const nested = { type: 'object', properties: { value: { oneOf: [{ type: 'string' }, { type: 'number' }] } } };
    assert.equal(check(nested, '{"value":"ok"}', dialect).verdict, 'PASS');
    assert.equal(check(nested, '{"value":false}', dialect).verdict, 'FAIL');
  }
  assert.equal(check({ anyOf: [{ type: 'string', nullable: true }, { type: 'number' }] }, 'null', '3.0').verdict, 'PASS');
  assert.equal(check({ anyOf: [{ type: 'null' }, { type: 'number' }] }, 'null').verdict, 'PASS');
  assert.equal(check({ anyOf: [{ type: 'null' }] }, 'null', '3.0').verdict, 'UNSUPPORTED');
});

test('composition fails closed on unsupported branches, invalid lists and evaluation budget', () => {
  for (const schema of [
    { anyOf: [] }, { oneOf: {} }, { allOf: Array(17).fill({ type: 'string' }) },
    { anyOf: [{ type: 'string' }, { $ref: '#/components/schemas/Other' }] },
    { anyOf: [{ type: 'string' }], maxLength: 1 },
  ]) assert.equal(check(schema, '"a"').verdict, 'UNSUPPORTED');
  let deep = { type: 'string' };
  for (let i = 0; i < 18; i++) deep = { allOf: [deep] };
  assert.equal(check(deep, '"a"').verdict, 'UNSUPPORTED');
  const wide = { allOf: Array.from({ length: 16 }, () => ({ type: 'array', items: { type: 'number' } })) };
  assert.equal(check(wide, '[' + Array(70000).fill('1').join(',') + ']').reason, 'observationLimit');
  const invalid = { oneOf: [{ type: 'object' }, { type: 'string' }] };
  assert.equal(check(invalid, '{"a":1,"a":2}').reason, 'ambiguousJson');
});

test('real fixture evaluates overlapping response schema composition and preserves privacy', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const schema = { allOf: [
      { type: 'object', required: ['quantity'] },
      { type: 'object', properties: { quantity: { oneOf: [
        { type: 'integer', minimum: 1 }, { type: 'number', exclusiveMaximum: 0 },
      ] } } },
    ] };
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': { schema } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const preview = staticRequestPreview(inventory.operations[0], environment);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
  }
});
