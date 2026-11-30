import assert from 'node:assert/strict';
import test from 'node:test';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';

test('local profile is canonical, bounded, immutable and read-only', () => {
  const profile = localEnvironment('http://127.0.0.1:8080/');
  assert.equal(profile.baseUrl, 'http://127.0.0.1:8080');
  assert.equal(localEnvironment('http://[::1]:65535').baseUrl, 'http://[::1]:65535');
  assert.deepEqual(profile.allowedMethods, ['GET', 'HEAD']);
  assert.equal(profile.maxRequests, 100);
  assert.equal(profile.requestTimeoutMs, 10000);
  assert.equal(profile.runTimeoutMs, 120000);
  assert.equal(profile.maxResponseBytes, 1048576);
  assert.ok(Object.isFrozen(profile) && Object.isFrozen(profile.allowedMethods));
});

test('local target rejects aliases, external origins, implicit ports, credentials and paths', () => {
  for (const input of ['http://localhost:80', 'http://127.1:80', 'http://2130706433:80',
    'http://127.0.0.2:80', 'http://[::ffff:127.0.0.1]:80', 'http://example.com:80',
    'http://127.0.0.1', 'http://127.0.0.1:0', 'http://127.0.0.1:65536',
    'http://127.0.0.1:080', 'http://user:secret@127.0.0.1:80',
    'http://127.0.0.1:80/path', 'http://127.0.0.1:80/?q=secret',
    'http://127.0.0.1:80/#x', 'https://127.0.0.1:80', 'http://127.0.0.1:80\n']) {
    assert.throws(() => localEnvironment(input), /INVALID_LOCAL_TARGET/);
  }
});

test('environment is visible only in trusted selected project, in all locales, with intent-only actions', () => {
  const environment = localEnvironment('http://127.0.0.1:8080');
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', environment };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(environment.baseUrl));
    assert.ok(html.includes(labels.environmentClear));
    assert.ok(html.includes(labels.environmentConfigure));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(environment.baseUrl));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, project: undefined }).includes(environment.baseUrl));
  }
  assert.equal(panelAction({ action: 'configure-environment' }), 'configure-environment');
  assert.equal(panelAction({ action: 'clear-environment' }), 'clear-environment');
  assert.equal(panelAction({ action: 'configure-environment', url: 'http://evil' }), undefined);
});
