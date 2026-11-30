import assert from 'node:assert/strict';
import test from 'node:test';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const parse = (operation, openapi = '3.1.0') => importOpenApiJson(JSON.stringify({
  openapi, paths: { '/orders': { post: operation } },
}), 'api.json');
const content = (inventory) => inventory.content[inventory.operations[0].id];

test('inventories request media types and exact, range and default responses in both dialects', () => {
  for (const dialect of ['3.0.3', '3.1.0']) {
    const result = parse({
      requestBody: { content: { 'application/json': {}, 'application/xml': {} } },
      responses: {
        201: { content: { 'application/json': {} } },
        204: { description: 'empty' },
        '4XX': { content: { 'application/problem+json': {} } },
        default: { content: { '*/*': {} } },
      },
    }, dialect);
    assert.deepEqual(content(result), {
      request: ['application/json', 'application/xml'],
      responses: [
        { status: '201', mediaTypes: ['application/json'] },
        { status: '204', mediaTypes: [] },
        { status: '4XX', mediaTypes: ['application/problem+json'] },
        { status: 'default', mediaTypes: ['*/*'] },
      ],
    });
    assert.deepEqual(result.diagnostics, []);
    assert.ok(Object.isFrozen(content(result).responses));
  }
});

test('unsupported media types, invalid statuses and references are diagnosed without expansion', () => {
  const result = parse({
    requestBody: { $ref: '../outside.json' },
    responses: {
      999: {},
      200: { content: { '<script>': {}, 'text/plain': {} } },
      400: { $ref: '#/unknown' },
    },
  });
  assert.deepEqual(content(result), { request: [], responses: [{ status: '200', mediaTypes: ['text/plain'] }] });
  for (const code of ['CONTENT_REFERENCE_UNSUPPORTED', 'INVALID_RESPONSE', 'UNSUPPORTED_MEDIA_TYPE']) {
    assert.ok(result.diagnostics.some((d) => d.code === code));
  }
});

test('inventory and localized rendering omit raw schema, descriptions and examples', () => {
  const inventory = parse({
    requestBody: { content: { 'application/json': { example: 'secret-canary' } } },
    responses: { 201: { description: 'secret-canary', content: { 'text/plain': {} } } },
  });
  assert.ok(!JSON.stringify(inventory).includes('secret-canary'));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const html = renderPanel('a'.repeat(32), labels, { trusted: true, hasWorkspace: true, project: 'fixture', inventory });
    assert.ok(html.includes(labels.declaredContent));
    assert.ok(html.includes('application/json'));
    assert.ok(html.includes('text/plain'));
    assert.ok(!html.includes('secret-canary'));
  }
});

test('response and media type inventories are bounded', () => {
  const inventory = parse({
    requestBody: { content: Object.fromEntries(Array.from({ length: 17 }, (_, i) => ['application/x-' + i, {}])) },
    responses: Object.fromEntries(Array.from({ length: 33 }, (_, i) => [String(200 + i), {}])),
  });
  assert.deepEqual(content(inventory), { request: [], responses: [] });
  assert.ok(inventory.diagnostics.some((d) => d.code === 'MEDIA_TYPE_LIMIT'));
  assert.ok(inventory.diagnostics.some((d) => d.code === 'RESPONSE_LIMIT'));
});

test('required response headers are normalized, bounded and optional declarations are not asserted', () => {
  for (const dialect of ['3.0.3', '3.1.0']) {
    const inventory = parse({ responses: { 200: { headers: {
      'X-Required': { required: true, example: 'private-canary' },
      'X-Optional': { required: false }, 'X-Default': {}, 'Content-Type': { required: true },
    } } } }, dialect);
    assert.deepEqual(content(inventory).responses[0].requiredHeaders, ['x-required']);
    assert.deepEqual(inventory.diagnostics, []);
    assert.ok(!JSON.stringify(inventory).includes('private-canary'));
  }
  const invalid = parse({ responses: { 200: { headers: {
    'X-Required': { required: true }, 'x-required': {}, 'bad name': {}, 'X-Bad': { required: 'true' },
  } } } });
  assert.equal(invalid.diagnostics.filter((item) => item.code === 'INVALID_RESPONSE_HEADER').length, 3);
  const excessive = parse({ responses: { 200: { headers: Object.fromEntries(
    Array.from({ length: 33 }, (_, index) => ['X-' + index, { required: true }]),
  ) } } });
  assert.ok(excessive.diagnostics.some((item) => item.code === 'INVALID_RESPONSE_HEADERS'));
});
