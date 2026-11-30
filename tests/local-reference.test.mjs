import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveLocalReference } from '../packages/adapters/src/local-reference.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';

test('RFC 6901 local fragments decode slash, tilde, percent and array indices', () => {
  const doc = { 'a/b': { '~key': ['value'] }, 'with space': true, '': 0 };
  assert.deepEqual(resolveLocalReference(doc, '#/a~1b/~0key/0'), { ok: true, value: 'value' });
  assert.deepEqual(resolveLocalReference(doc, '#/with%20space'), { ok: true, value: true });
  assert.deepEqual(resolveLocalReference(doc, '#/'), { ok: true, value: 0 });
  assert.deepEqual(resolveLocalReference(doc, '#'), { ok: true, value: doc });
});

test('references never follow external paths, malformed pointers or inherited properties', () => {
  const doc = { a: ['value'] };
  for (const ref of ['https://example.invalid/api.json', '../outside.yaml#/a', 'file:///tmp/a']) {
    assert.deepEqual(resolveLocalReference(doc, ref), {
      ok: false,
      code: 'REFERENCE_EXTERNAL_UNSUPPORTED',
    });
  }
  for (const ref of ['#anchor', '#/a~2b', '#/%ZZ', '#/a/01', '#/a/length']) {
    assert.deepEqual(resolveLocalReference(doc, ref), { ok: false, code: 'REFERENCE_INVALID_POINTER' });
  }
  for (const ref of ['#/missing', '#/a/2', '#/constructor']) {
    assert.deepEqual(resolveLocalReference(doc, ref), { ok: false, code: 'REFERENCE_NOT_FOUND' });
  }
});

test('pure reference chains are bounded and cycles or siblings are rejected', () => {
  const doc = {
    a: { $ref: '#/b' },
    b: { $ref: '#/a' },
    c: { $ref: '#/target' },
    d: { $ref: '#/target', summary: 'ambiguous' },
    target: { get: {} },
  };
  assert.deepEqual(resolveLocalReference(doc, '#/a'), { ok: false, code: 'REFERENCE_CYCLE' });
  assert.deepEqual(resolveLocalReference(doc, '#/c'), { ok: true, value: doc.target });
  assert.deepEqual(resolveLocalReference(doc, '#/d'), {
    ok: false,
    code: 'REFERENCE_SIBLINGS_UNSUPPORTED',
  });
  assert.deepEqual(resolveLocalReference(doc, '#/' + 'a'.repeat(2048)), {
    ok: false,
    code: 'REFERENCE_LIMIT',
  });
});

test('path-item reference preserves alias path and resolves nested response schema references', () => {
  const doc = {
    openapi: '3.1.0',
    paths: {
      '/alias': { $ref: '#/components/pathItems/Orders' },
      '/ambiguous': { $ref: '#/components/pathItems/Orders', post: {} },
      '/scalar': { $ref: '#/x-value' },
    },
    components: {
      pathItems: {
        Orders: {
          get: { responses: { 200: { $ref: '#/components/responses/Success' } } },
        },
      },
      responses: { Success: { description: 'Synthetic response', content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } } },
      schemas: { Order: { type: 'object' } },
    },
    'x-value': 5,
  };
  const result = importOpenApiJson(JSON.stringify(doc), 'fixture.json');
  assert.deepEqual(result.operations.map((o) => [o.method, o.path]), [['GET', '/alias']]);
  assert.ok(!result.diagnostics.some((d) => d.code === 'REFERENCE_NOT_EXPANDED'));
  assert.equal(result.content[result.operations[0].id].responses[0].schemaRules[0].rule.kind, 'type');
  assert.ok(result.diagnostics.some((d) => d.code === 'REFERENCE_SIBLINGS_UNSUPPORTED'));
  assert.ok(result.diagnostics.some((d) => d.code === 'INVALID_PATH_ITEM'));
});
