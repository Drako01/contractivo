import assert from 'node:assert/strict';
import test from 'node:test';
import { assertRootSchema, compileRootSchema } from '../packages/core/src/schema-assertion.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const check = (schema, json, dialect = '3.1') => assertRootSchema(compileRootSchema(schema, dialect), json);
test('negation, nested constraints and explicit siblings preserve dialect and exact numbers', () => {
  for (const dialect of ['3.0', '3.1']) {
    assert.equal(check({ not: { type: 'integer' } }, '1.5', dialect).verdict, 'PASS');
    assert.equal(check({ not: { type: 'integer' } }, '1', dialect).verdict, 'FAIL');
    assert.equal(check({ type: 'number', not: { type: 'number', minimum: 1 } }, '0.999999999999999999', dialect).verdict, 'PASS');
    assert.equal(check({ type: 'number', not: { type: 'number', minimum: 1 } }, '1', dialect).verdict, 'FAIL');
    assert.equal(check({ not: { type: 'string', pattern: 'x' } }, '1', dialect).verdict, 'UNSUPPORTED');
    assert.equal(check({ not: { type: 'string' } }, '{', dialect).reason, 'invalidJson');
  }
});

test('3.1 boolean schemas and conditions select exactly the applicable branch', () => {
  assert.equal(check(true, 'null').verdict, 'PASS');
  assert.equal(check(false, 'null').verdict, 'FAIL');
  assert.equal(check(true, undefined).verdict, 'INCONCLUSIVE');
  assert.equal(check(true, 'null', '3.0').verdict, 'UNSUPPORTED');
  assert.equal(check({ type: 'array', items: false }, '[]').verdict, 'PASS');
  assert.equal(check({ type: 'array', items: false }, '[1]').verdict, 'FAIL');
  assert.equal(check({ not: false }, 'null').verdict, 'PASS');
  assert.equal(check({ oneOf: [true, false] }, 'null').verdict, 'PASS');
  assert.equal(check({ oneOf: [true, true] }, 'null').verdict, 'FAIL');
  const schema = { if: { type: 'number', minimum: 1 }, then: { type: 'integer' }, else: { type: 'string' } };
  for (const [json, verdict] of [['2', 'PASS'], ['1.5', 'FAIL'], ['"ok"', 'PASS'], ['0', 'FAIL'], ['null', 'FAIL']]) {
    assert.equal(check(schema, json).verdict, verdict);
  }
  assert.equal(check(schema, '2', '3.0').verdict, 'UNSUPPORTED');
  assert.equal(check({ if: true, then: false }, '1').verdict, 'FAIL');
  assert.equal(check({ if: false, then: false }, '1').verdict, 'PASS');
  assert.equal(check({ if: false, else: false }, '1').verdict, 'FAIL');
  assert.equal(check({ if: true }, '1').verdict, 'PASS');
  assert.equal(check({ if: true, then: true, else: { pattern: 'x' } }, '1').verdict, 'UNSUPPORTED');
  assert.equal(check({ then: true }, '1').verdict, 'UNSUPPORTED');
});

test('evaluation exhaustion cannot be negated or select an alternative conditional branch', () => {
  const wide = { allOf: Array.from({ length: 16 }, () => ({ type: 'array', items: { type: 'number' } })) };
  const json = '[' + Array(70000).fill('1').join(',') + ']';
  assert.equal(check({ not: wide }, json).reason, 'observationLimit');
  assert.equal(check({ if: wide, then: false, else: true }, json).verdict, 'INCONCLUSIVE');
  assert.equal(check({ not: { type: 'object' } }, '{"a":1,"a":2}').reason, 'ambiguousJson');
});

test('real fixture verifies conditional referenced response schema without retaining observations', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const schema = { type: 'object', required: ['quantity'], properties: { quantity: {
      if: { type: 'number' }, then: { type: 'integer', minimum: 1 }, else: false,
    } } };
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': {
        schema: { $ref: '#/components/schemas/Order' },
      } } } } } },
    }, components: { schemas: { Order: schema } } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const previews = availableRequestPreviews(inventory, environment);
    assert.equal(previews.length, 1);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, previews[0], Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
    assert.ok(!JSON.stringify(result.schema).includes('quantity'));
  }
});
