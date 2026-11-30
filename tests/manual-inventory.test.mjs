import assert from 'node:assert/strict';
import test from 'node:test';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';

test('manual declarations have distinct provenance, stable operation IDs and version fingerprints', () => {
  const first = manualInventory([{ method: 'GET', path: '/orders/{id}' }]);
  const second = manualInventory([...first.operations, { method: 'POST', path: '/orders' }]);
  assert.equal(first.dialect, 'manual');
  assert.equal(first.source.kind, 'manual');
  assert.equal(first.operations[0].id, second.operations[0].id);
  assert.notEqual(first.source.sha256, second.source.sha256);
  assert.equal(first.source.sha256, manualInventory([{ method: 'GET', path: '/orders/{id}' }]).source.sha256);
  assert.ok(Object.isFrozen(first.operations));
});

test('manual inventory rejects duplicates, unknown methods, unsafe paths and excess operations', () => {
  const entry = { method: 'GET', path: '/orders' };
  assert.throws(() => manualInventory([entry, entry]), /DUPLICATE_MANUAL_OPERATION/);
  assert.throws(() => manualInventory([{ ...entry, method: 'CONNECT' }]), /INVALID_METHOD/);
  for (const path of ['https://example.invalid', '//example.invalid', '/x?secret=1', '/' + 'x'.repeat(2048)]) {
    assert.throws(() => manualInventory([{ ...entry, path }]), /INVALID_OPERATION_PATH/);
  }
  assert.throws(() => manualInventory(Array.from({ length: 101 }, (_, i) => ({ ...entry, path: '/' + i }))), /MANUAL_OPERATION_LIMIT/);
});

test('manual action carries no path, method or credentials from the webview', () => {
  assert.equal(panelAction({ action: 'add-manual' }), 'add-manual');
  assert.equal(panelAction({ action: 'add-manual', path: '/orders' }), undefined);
  assert.equal(panelAction({ action: 'add-manual', method: 'GET' }), undefined);
});

test('manual mode is explicit, localized and hidden in restricted workspaces', () => {
  const inventory = manualInventory([{ method: 'GET', path: '/<img>' }]);
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.manualTitle));
    assert.ok(html.includes(labels.manualSource));
    assert.ok(html.includes(labels.manualHint));
    assert.ok(html.includes('&lt;img&gt;'));
    const locked = renderPanel('a'.repeat(32), labels, { ...state, trusted: false });
    assert.ok(!locked.includes('id="manual"'));
    assert.ok(!locked.includes('&lt;img&gt;'));
  }
});
