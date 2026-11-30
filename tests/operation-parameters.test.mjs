import assert from 'node:assert/strict';
import test from 'node:test';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const parse = (pathItem) => importOpenApiJson(JSON.stringify({
  openapi: '3.1.0', paths: { '/orders/{id}': pathItem },
}), 'api.json');
const parameters = (inventory) => inventory.parameters[inventory.operations[0].id];

test('path parameters are inherited and overridden by operation location and name', () => {
  const result = parse({
    parameters: [{ name: 'id', in: 'path', required: true }, { name: 'q', in: 'query' }],
    get: { parameters: [{ name: 'q', in: 'query', required: true }, { name: 'q', in: 'header' }] },
  });
  assert.deepEqual(parameters(result), [
    { name: 'id', in: 'path', required: true },
    { name: 'q', in: 'query', required: true },
    { name: 'q', in: 'header', required: false },
  ]);
  assert.deepEqual(result.diagnostics, []);
  assert.ok(Object.isFrozen(parameters(result)));
});

test('invalid, duplicate, unresolved and oversized parameter lists remain unverified', () => {
  for (const [input, code] of [
    [[{ name: 'id', in: 'path' }], 'INVALID_PARAMETER'],
    [[{ name: 'q', in: 'query' }, { name: 'q', in: 'query' }], 'DUPLICATE_PARAMETER'],
    [[{ $ref: '../outside.yaml' }], 'PARAMETER_REFERENCE_UNSUPPORTED'],
    [Array.from({ length: 101 }, (_, i) => ({ name: String(i), in: 'query' })), 'PARAMETER_LIMIT'],
    [{ name: 'q' }, 'INVALID_PARAMETERS'],
  ]) {
    const result = parse({ get: { parameters: input } });
    assert.deepEqual(parameters(result), []);
    assert.ok(result.diagnostics.some((d) => d.code === code));
  }
});

test('declared metadata excludes raw examples and is escaped in all three locales', () => {
  const name = '<img src=x onerror=alert(1)>';
  const inventory = parse({ get: { parameters: [
    { name, in: 'query', example: 'secret-canary', schema: { default: 'secret-canary' } },
  ] } });
  assert.ok(!JSON.stringify(inventory).includes('secret-canary'));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const html = renderPanel('a'.repeat(32), labels, { trusted: true, hasWorkspace: true, project: 'fixture', inventory });
    assert.ok(html.includes(labels.parameters));
    assert.ok(html.includes(labels.optional));
    assert.ok(html.includes('&lt;img'));
    assert.ok(!html.includes(name));
    assert.ok(!html.includes('secret-canary'));
  }
});

test('path template bindings distinguish missing and unused declarations without discarding metadata', () => {
  const result = parse({ get: { parameters: [
    { name: 'id', in: 'query' },
    { name: 'other', in: 'path', required: true },
  ] } });
  assert.equal(parameters(result).length, 2);
  assert.deepEqual(result.diagnostics.map((d) => d.code), ['PATH_PARAMETER_MISSING', 'PATH_PARAMETER_UNUSED']);
  assert.ok(result.diagnostics.every((d) => d.pointer === '/paths/~1orders~1{id}/get'));
});

test('path templates detect malformed braces and accept repeated bindings with operation overrides', () => {
  const read = (path, item) => importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: { [path]: item } }), 'api.json');
  for (const path of ['/orders/{}', '/orders/{id', '/orders/{{id}}', '/orders/{a/b}']) {
    assert.ok(read(path, { get: {} }).diagnostics.some((d) => d.code === 'INVALID_PATH_TEMPLATE'));
  }
  const good = read('/{id}/orders/{id}', {
    parameters: [{ name: 'id', in: 'path', required: true }],
    get: { parameters: [{ name: 'id', in: 'path', required: true }] },
  });
  assert.deepEqual(good.diagnostics, []);
  assert.equal(parameters(good).length, 1);
  assert.deepEqual(read('/orders', { get: { parameters: [{ name: 'id', in: 'path', required: true }] } }).diagnostics.map((d) => d.code), ['PATH_PARAMETER_UNUSED']);
});
