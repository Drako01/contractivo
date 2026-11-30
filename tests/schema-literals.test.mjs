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
test('scalar enum compares typed values, escapes and exact numeric observations in both dialects', () => {
  for (const dialect of ['3.0', '3.1']) {
    const schema = { enum: ['1', 2, false, null, '😀'] };
    for (const json of ['"1"', '2.0', '2e0', 'false', 'null', '"😀"', '"\\ud83d\\ude00"']) {
      assert.equal(check(schema, json, dialect).verdict, 'PASS');
    }
    for (const json of ['1', '"2"', 'true', '"false"', '2.000000000000000001', '[]', '{}']) {
      assert.equal(check(schema, json, dialect).verdict, 'FAIL');
    }
    assert.equal(check({ type: 'string', enum: [1, 'ok'] }, '1', dialect).verdict, 'FAIL');
    assert.equal(check({ enum: [0] }, '-0.0', dialect).verdict, 'PASS');
  }
  assert.equal(check({ type: 'string', nullable: true, enum: ['ok'] }, 'null', '3.0').verdict, 'FAIL');
  assert.equal(check({ type: 'string', nullable: true, enum: ['ok', null] }, 'null', '3.0').verdict, 'PASS');
});

test('const preserves falsy values, conjunctions and nested logical semantics', () => {
  for (const value of [false, null, 0, '', 'canary']) {
    assert.equal(check({ const: value }, JSON.stringify(value)).verdict, 'PASS');
  }
  assert.equal(check({ const: false }, 'true').verdict, 'FAIL');
  assert.equal(check({ const: 1 }, '1.000000000000000001').verdict, 'FAIL');
  assert.equal(check({ const: 'a', enum: ['b'] }, '"a"').verdict, 'FAIL');
  assert.equal(check({ const: 'a' }, '"a"', '3.0').verdict, 'UNSUPPORTED');
  const schema = { type: 'object', required: ['mode'], properties: {
    mode: { if: { const: 'a' }, then: { enum: ['a'] }, else: { not: { const: 'b' } } },
  } };
  assert.equal(check(schema, '{"mode":"a"}').verdict, 'PASS');
  assert.equal(check(schema, '{"mode":"b"}').verdict, 'FAIL');
  assert.equal(check(schema, '{}').verdict, 'FAIL');
  assert.equal(check(schema, '{"mode":"a","mode":"b"}').reason, 'ambiguousJson');
});

test('unsupported literals, malformed enums, numeric source rounding and observation limits fail closed', () => {
  for (const schema of [
    { enum: [] }, { enum: [1, 1] }, { enum: [1.5] }, { enum: [{ x: 1.5 }] }, { enum: 'a' },
    { enum: Array.from({ length: 65 }, (_, i) => i) }, { const: [0.1] }, { const: 0.1 },
    { const: 'x'.repeat(1025) }, { const: Number.MAX_SAFE_INTEGER + 1 },
  ]) assert.equal(check(schema, '1').verdict, 'UNSUPPORTED');
  assert.equal(check({ enum: [1] }, '1e10000').reason, 'observationLimit');
  const doc = '{"openapi":"3.1.0","paths":{"/orders":{"get":{"responses":{"200":{"content":{"application/json":{"schema":{"const":1.000000000000000001}}}}}}}}}';
  const inventory = importOpenApiJson(doc, 'fixture.json');
  assert.equal(inventory.content[inventory.operations[0].id].responses[0].schemaRules[0].rule.kind, 'unsupported');
});

test('real fixture validates scalar literals in referenced schemas without returning observed or expected values', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': {
        schema: { $ref: '#/components/schemas/Order' },
      } } } } } },
    }, components: { schemas: { Order: { type: 'object', properties: {
      quantity: { const: 1 }, sku: { enum: ['fixture-only'] },
    } } } } }), 'fixture.json');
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
