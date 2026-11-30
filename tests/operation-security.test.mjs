import assert from 'node:assert/strict';
import test from 'node:test';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';

const schemes = {
  bearer: { type: 'http', scheme: 'bearer', description: 'secret-canary' },
  oauth: { type: 'oauth2', flows: {} },
};
const parse = (extra = {}) => importOpenApiJson(JSON.stringify({
  openapi: '3.1.0', paths: { '/orders': { get: {} } },
  components: { securitySchemes: schemes }, ...extra,
}), 'api.json');
const security = (inventory, method = 'GET') => inventory.security[inventory.operations.find((o) => o.method === method).id];

test('preserves inherited OR alternatives and AND schemes including anonymous alternative', () => {
  const inventory = parse({ security: [{ bearer: [], oauth: ['orders:read'] }, {}] });
  assert.deepEqual(security(inventory), {
    source: 'contract', complete: true, alternatives: [
      [{ name: 'bearer', type: 'http', scopesOrRoles: [] },
        { name: 'oauth', type: 'oauth2', scopesOrRoles: ['orders:read'] }],
      [],
    ],
  });
  assert.deepEqual(inventory.diagnostics, []);
  assert.ok(Object.isFrozen(security(inventory).alternatives[0]));
});

test('operation override, explicit none and absent declaration remain distinct', () => {
  const inventory = parse({ security: [{ bearer: [] }], paths: {
    '/orders': { get: {}, post: { security: [] }, delete: { security: [{ oauth: ['write'] }] } },
  } });
  assert.equal(security(inventory, 'GET').source, 'contract');
  assert.deepEqual(security(inventory, 'POST'), { source: 'operation', complete: true, alternatives: [] });
  assert.equal(security(inventory, 'DELETE').alternatives[0][0].name, 'oauth');
  assert.equal(security(parse()), undefined);
});

test('malformed, unknown, oversized and unsupported security definitions fail closed', () => {
  for (const [extra, code] of [
    [{ security: {} }, 'INVALID_SECURITY_REQUIREMENTS'],
    [{ security: [{ missing: [] }] }, 'SECURITY_SCHEME_NOT_FOUND'],
    [{ security: Array.from({ length: 17 }, () => ({})) }, 'SECURITY_REQUIREMENT_LIMIT'],
    [{ security: [{ bearer: ['role'] }], openapi: '3.0.3' }, 'INVALID_SECURITY_SCHEME_REQUIREMENT'],
    [{ security: [{ remote: [] }], components: { securitySchemes: { remote: { $ref: '../other.json' } } } }, 'SECURITY_REFERENCE_UNSUPPORTED'],
  ]) {
    const inventory = parse(extra);
    assert.deepEqual(security(inventory), { source: 'contract', complete: false, alternatives: [] });
    assert.ok(inventory.diagnostics.some((d) => d.code === code));
  }
});

test('localized security metadata escapes scopes and never copies descriptions or flow details', () => {
  const inventory = parse({ security: [{ oauth: ['<img src=x>'] }, {}] });
  assert.ok(!JSON.stringify(inventory).includes('secret-canary'));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const html = renderPanel('a'.repeat(32), labels, { trusted: true, hasWorkspace: true, project: 'fixture', inventory });
    assert.ok(html.includes(labels.declaredSecurity));
    assert.ok(html.includes(labels.securityAnonymous));
    assert.ok(html.includes('&lt;img src=x&gt;'));
    assert.ok(!html.includes('<img src=x>'));
    assert.ok(!html.includes('secret-canary'));
  }
});
