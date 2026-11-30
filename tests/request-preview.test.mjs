import assert from 'node:assert/strict';
import test from 'node:test';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';

const target = localEnvironment('http://127.0.0.1:8080');
const manual = (method, path) => manualInventory([{ method, path }]);
const inventory = manual('GET', '/health');

test('literal preview is exact, immutable and bounded without network', () => {
  const preview = staticRequestPreview(inventory.operations[0], target);
  assert.deepEqual(preview, {
    operationId: inventory.operations[0].id, contractSha256: inventory.source.sha256,
    method: 'GET', url: 'http://127.0.0.1:8080/health',
    requestCount: 1, requestTimeoutMs: 10000, maxResponseBytes: 1048576,
  });
  assert.ok(Object.isFrozen(preview));
  assert.equal(staticRequestPreview(manual('HEAD', '/').operations[0], localEnvironment('http://[::1]:8080')).url, 'http://[::1]:8080/');
  for (const path of ['/a/{id}', '/a/../b', '/a/./b', '/a//b', '/%2e%2e', '/%2f', '/a;v', '/a💡']) {
    assert.throws(() => staticRequestPreview(manual('GET', path).operations[0], target), /UNSUPPORTED_PREVIEW_PATH/);
  }
  assert.throws(() => staticRequestPreview(manual('POST', '/health').operations[0], target), /UNSUPPORTED_PREVIEW_METHOD/);
});

test('preview subset excludes partial inventories and declared credentials, body or parameters', () => {
  const parse = (doc) => importOpenApiJson(JSON.stringify({ openapi: '3.1.0', ...doc }), 'api.json');
  const report = parse({ paths: {
    '/health': { get: {} },
    '/query': { get: { parameters: [{ in: 'query', name: 'q' }] } },
    '/body': { get: { requestBody: { content: { 'application/json': {} } } } },
    '/secure': { get: { security: [{ key: [] }] } },
    '/mutate': { post: {} },
  }, components: { securitySchemes: { key: { type: 'apiKey' } } } });
  assert.deepEqual(availableRequestPreviews(report, target).map((p) => p.url), ['http://127.0.0.1:8080/health']);
  assert.deepEqual(availableRequestPreviews(parse({ paths: { '/bad': { get: null }, '/health': { get: {} } } }), target), []);
});

test('changing root, inventory or environment invalidates preview and trust loss purges it', () => {
  const sessions = new ProjectSessions();
  sessions.reconcile(['one', 'two'], true);
  sessions.select('one');
  sessions.inventory = inventory;
  sessions.environment = target;
  const preview = staticRequestPreview(inventory.operations[0], target);
  sessions.preview = preview;
  assert.equal(sessions.preview, preview);
  sessions.environment = target;
  assert.equal(sessions.preview, undefined);
  sessions.preview = preview;
  sessions.inventory = inventory;
  assert.equal(sessions.preview, undefined);
  sessions.preview = preview;
  sessions.select('two');
  sessions.select('one');
  assert.equal(sessions.preview, undefined);
  sessions.preview = preview;
  sessions.reconcile(['one', 'two'], false);
  assert.equal(sessions.preview, undefined);
});

test('preview panel is localized and unavailable in restricted mode; bridge accepts intent only', () => {
  const preview = staticRequestPreview(inventory.operations[0], target);
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment: target, preview };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.previewHint));
    assert.ok(html.includes(preview.url));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(preview.url));
  }
  assert.equal(panelAction({ action: 'preview-request' }), 'preview-request');
  assert.equal(panelAction({ action: 'preview-request', url: 'http://example.invalid' }), undefined);
});
