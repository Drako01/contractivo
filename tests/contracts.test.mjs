import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { operationRef } from '../packages/core/src/contracts.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';

const fixture = readFileSync(new URL('../fixtures/shop/openapi.json', import.meta.url), 'utf8');
const source = { kind: 'manual', path: 'manual.json', sha256: 'a'.repeat(64) };
const parse = (paths, openapi = '3.0.3') =>
  importOpenApiJson(JSON.stringify({ openapi, paths }), 'api.json');

test('manual identities are stable across contract versions and distinguish provenance', () => {
  const first = operationRef('GET', '/orders', source);
  assert.equal(first.id, operationRef('GET', '/orders', { ...source, sha256: 'b'.repeat(64) }).id);
  assert.notEqual(first.id, operationRef('POST', '/orders', source).id);
  assert.notEqual(first.id, operationRef('GET', '/orders', { ...source, kind: 'openapi' }).id);
  assert.ok(Object.isFrozen(first.source));
});

test('rejects invalid methods, paths, and source provenance', () => {
  assert.throws(() => operationRef('CONNECT', '/', source), /INVALID_METHOD/);
  for (const path of ['https://example.com', '//example.com', '/a?x=1', '/a#x', '/a b']) {
    assert.throws(() => operationRef('GET', path, source), /INVALID_OPERATION_PATH/);
  }
  for (const path of ['/tmp/api.json', '../api.json', 'C:/api.json', 'a/../b.json']) {
    assert.throws(() => operationRef('GET', '/', { ...source, path }), /INVALID_SOURCE/);
  }
});

test('imports synthetic OpenAPI 3.1 and inventories 3.0 separately', () => {
  const report = importOpenApiJson(fixture, 'fixtures/shop/openapi.json');
  assert.equal(report.dialect, '3.1');
  assert.equal(report.operations.length, 3);
  assert.match(report.source.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(report.diagnostics, []);
  assert.equal(parse({ '/health': { get: {} } }).dialect, '3.0');
  assert.throws(() => parse({}, '2.0.0'), /UNSUPPORTED_DIALECT/);
});

test('unresolved references are explicit and referenced path items are excluded', () => {
  const report = parse({
    '/remote': { $ref: 'https://example.invalid/api.json' },
    '/local': { $ref: '#/paths/~1local' },
    '/orders': { get: { responses: { 200: { $ref: '#/components/responses/Order' } } } },
    '/bad': { get: null },
  });
  assert.equal(report.operations.length, 1);
  assert.ok(report.diagnostics.some((d) => d.code === 'REFERENCE_EXTERNAL_UNSUPPORTED'));
  assert.ok(report.diagnostics.some((d) => d.code === 'REFERENCE_CYCLE'));
  assert.ok(report.diagnostics.some((d) => d.code === 'REFERENCE_NOT_FOUND'));
  assert.ok(report.diagnostics.some((d) => d.pointer === '/paths/~1bad/get'));
});

test('rejects malformed, oversized, deeply nested and unsafe documents', () => {
  assert.throws(() => importOpenApiJson('{', 'api.json'), /INVALID_JSON/);
  assert.throws(() => importOpenApiJson(' '.repeat(1024 * 1024 + 1), 'api.json'), /DOCUMENT_LIMIT/);
  assert.throws(() => importOpenApiJson('['.repeat(66) + '0' + ']'.repeat(66), 'api.json'), /DOCUMENT_LIMIT/);
  assert.throws(() => importOpenApiJson('{"openapi":"3.1.0","paths":{"__proto__":{}}}', 'api.json'), /UNSAFE_KEY/);
  assert.throws(() => importOpenApiJson('{"openapi":"3.1.0","paths":[]}', 'api.json'), /INVALID_PATHS/);
});

test('JSON rejects duplicate declarations including escaped equivalent keys', () => {
  for (const input of [
    '{"openapi":"3.1.0","paths":{},"paths":{}}',
    '{"openapi":"3.1.0","paths":{"/a":{"get":{},"get":{}}}}',
    '{"openapi":"3.1.0","paths":{},"x-list":[{"a":1,"\\u0061":2}]}',
    '{"openapi":"3.1.0","paths":{},"x-value":{"__proto__":0,"__proto__":1}}',
  ]) {
    assert.throws(() => importOpenApiJson(input, 'api.json'), /DUPLICATE_JSON_KEY/);
  }
});

test('JSON permits repeated keys in independent objects and punctuation inside strings', () => {
  const input = JSON.stringify({
    openapi: '3.1.0',
    paths: { '/a': { get: {} }, '/b': { get: {} } },
    'x-list': [{ a: '":"{[]}\\' }, { a: 'a' }],
  });
  assert.equal(importOpenApiJson(input, 'api.json').operations.length, 2);
});
