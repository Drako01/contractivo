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
test('string formats validate exact calendar dates, UUID text and canonical IPv4 addresses', () => {
  const examples = [
    ['date', ['2000-02-29', '2024-02-29', '2026-11-30'], ['1900-02-29', '2023-02-29', '2026-04-31', '2026-00-01', '2026-01-00', '2026-1-01', '2026-01-01\n']],
    ['uuid', ['00000000-0000-0000-0000-000000000000', 'ABCDEF01-2345-6789-ABCD-EF0123456789'], ['abcdef0123456789abcdef0123456789', 'zbcdef01-2345-6789-abcd-ef0123456789', 'abcdef01-2345-6789-abcd-ef0123456789\n']],
    ['ipv4', ['0.0.0.0', '127.0.0.1', '255.255.255.255'], ['256.0.0.1', '01.0.0.1', '127.1', '0x7f.0.0.1', '1.2.3.4\n', '1.2.3.-1']],
  ];
  for (const dialect of ['3.0', '3.1']) {
    for (const [format, good, bad] of examples) {
      const schema = { type: 'string', format };
      for (const value of good) assert.equal(check(schema, JSON.stringify(value), dialect).verdict, 'PASS');
      for (const value of bad) assert.equal(check(schema, JSON.stringify(value), dialect).verdict, 'FAIL');
    }
  }
});

test('integer formats use signed exact boundaries without floating point rounding', () => {
  for (const dialect of ['3.0', '3.1']) {
    for (const [format, good, bad] of [
      ['int32', ['-2147483648', '2147483647', '2.0'], ['-2147483649', '2147483648', '1.5']],
      ['int64', ['-9223372036854775808', '9223372036854775807', '9.223372036854775807e18'], ['-9223372036854775809', '9223372036854775808', '9223372036854775807.0000000001']],
    ]) {
      const schema = { type: 'integer', format };
      for (const json of good) assert.equal(check(schema, json, dialect).verdict, 'PASS');
      for (const json of bad) assert.equal(check(schema, json, dialect).verdict, 'FAIL');
      assert.equal(check(schema, '1e10000', dialect).reason, 'observationLimit');
      assert.equal(check(schema, '"1"', dialect).verdict, 'FAIL');
    }
  }
});

test('format composition, nullability, malformed and unknown formats fail closed', () => {
  assert.equal(check({ type: 'string', nullable: true, format: 'date' }, 'null', '3.0').verdict, 'PASS');
  assert.equal(check({ type: ['integer', 'null'], format: 'int64' }, 'null').verdict, 'PASS');
  assert.equal(check({ not: { type: 'string', format: 'date' } }, '"2026-11-30"').verdict, 'FAIL');
  assert.equal(check({ not: { type: 'string', format: 'date' } }, '"bad"').verdict, 'PASS');
  for (const schema of [{ type: 'string', format: 'email' }, { type: 'string', format: 'custom' },
    { type: 'string', format: 1 }, { type: 'integer', format: 'uuid' }, { format: 'date' },
    { anyOf: [{ type: 'string' }, { type: 'string', format: 'unknown' }] }]) {
    assert.equal(check(schema, '"2026-11-30"').verdict, 'UNSUPPORTED');
  }
  assert.equal(check({ type: 'integer', format: 'int32' }, undefined).verdict, 'INCONCLUSIVE');
});

test('real fixture validates nested int64 format with no observed values in result', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': {
        schema: { type: 'object', required: ['quantity'], properties: { quantity: { type: 'integer', format: 'int64' } } },
      } } } } } },
    } }), 'fixture.json');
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

test('temporal formats require Gregorian date, complete clock and RFC 3339 offset', () => {
  for (const dialect of ['3.0', '3.1']) {
    for (const [format, good, bad] of [
      ['date-time', ['2024-02-29T23:59:59Z', '2000-02-29t00:00:00.123z', '2026-11-30T12:34:56-03:00'],
        ['2023-02-29T00:00:00Z', '2026-11-30 12:00:00Z', '2026-11-30T24:00:00Z', '2026-11-30T12:00:00', '2026-11-30T12:00:00+24:00']],
      ['time', ['00:00:00Z', '23:59:59.123456+05:30', '12:00:00-00:00'],
        ['12:00Z', '12:00:00', '12:60:00Z', '12:00:61Z', '12:00:00+01:60', '12:00:00Z\n']],
    ]) {
      for (const value of good) assert.equal(check({ type: 'string', format }, JSON.stringify(value), dialect).verdict, 'PASS');
      for (const value of bad) assert.equal(check({ type: 'string', format }, JSON.stringify(value), dialect).verdict, 'FAIL');
    }
  }
});

test('possible leap seconds are inconclusive even in negation or conditionals', () => {
  const schema = { type: 'string', format: 'date-time' };
  for (const value of ['2016-12-31T23:59:60Z', '2017-01-01T00:59:60+01:00']) {
    const json = JSON.stringify(value);
    assert.equal(check(schema, json).verdict, 'INCONCLUSIVE');
    assert.equal(check({ not: schema }, json).verdict, 'INCONCLUSIVE');
    assert.equal(check({ if: schema, then: false, else: true }, json).verdict, 'INCONCLUSIVE');
    assert.equal(check({ anyOf: [schema, { type: 'string' }] }, json).verdict, 'INCONCLUSIVE');
  }
  assert.equal(check(schema, '"2016-12-31T12:59:60Z"').verdict, 'FAIL');
  assert.equal(check({ type: 'string', format: 'time' }, '"23:59:60Z"').verdict, 'INCONCLUSIVE');
});

test('IPv6 and ASCII hostname formats require valid local syntax and no DNS', () => {
  for (const dialect of ['3.0', '3.1']) {
    for (const [format, good, bad] of [
      ['ipv6', ['::', '::1', '2001:db8::1', '::ffff:192.0.2.1', '2001:DB8:0:0:0:0:0:1'],
        ['127.0.0.1', '[::1]', 'fe80::1%eth0', '1::2::3', '2001:db8::g', '::1\n']],
      ['hostname', ['localhost', 'api.example.invalid', 'API-1.example.invalid.', 'xn--bcher-kva.example'],
        ['https://example.invalid', 'a..b', '-a.example', 'a-.example', 'a_b.example', 'a'.repeat(64) + '.example', 'a.example\n', '']],
    ]) {
      for (const value of good) assert.equal(check({ type: 'string', format }, JSON.stringify(value), dialect).verdict, 'PASS');
      for (const value of bad) assert.equal(check({ type: 'string', format }, JSON.stringify(value), dialect).verdict, 'FAIL');
    }
  }
});

test('HTTP fixture validates hostname format without DNS or exposing body values', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
      '/orders/synthetic-1': { get: { responses: { 200: { content: { 'application/json': {
        schema: { type: 'object', required: ['quantity', 'sku'], properties: {
          sku: { type: 'string', format: 'hostname' }, quantity: { type: 'integer' },
        } },
      } } } } } },
    } }), 'fixture.json');
    const environment = localEnvironment(fixture.origin);
    const previews = availableRequestPreviews(inventory, environment);
    assert.equal(previews.length, 1);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, previews[0], Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
  }
});
