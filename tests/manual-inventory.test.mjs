import assert from 'node:assert/strict';
import test from 'node:test';
import { changeManualOperation, manualInventory } from '../packages/adapters/src/manual-inventory.ts';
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

test('manual edit and removal rebuild provenance without changing the original snapshot', () => {
  const first = manualInventory([{ method: 'GET', path: '/orders' }, { method: 'POST', path: '/orders' }]);
  const edited = changeManualOperation(first, first.operations[1].id, { method: 'PATCH', path: '/orders/{id}' });
  assert.equal(edited.operations[0].id, first.operations[0].id);
  assert.equal(edited.operations[1].method, 'PATCH');
  assert.notEqual(edited.source.sha256, first.source.sha256);
  assert.equal(first.operations[1].method, 'POST');
  const remaining = changeManualOperation(edited, edited.operations[1].id);
  assert.equal(remaining.operations.length, 1);
  assert.equal(remaining.source.sha256, manualInventory([{ method: 'GET', path: '/orders' }]).source.sha256);
  assert.equal(changeManualOperation(remaining, remaining.operations[0].id), undefined);
});

test('manual changes reject unknown IDs, invalid replacements, duplicates and imported snapshots', () => {
  const first = manualInventory([{ method: 'GET', path: '/orders' }, { method: 'POST', path: '/orders' }]);
  assert.throws(() => changeManualOperation(first, 'stale'), /UNKNOWN_MANUAL_OPERATION/);
  assert.throws(() => changeManualOperation(first, first.operations[1].id, { method: 'GET', path: '/orders' }), /DUPLICATE_MANUAL_OPERATION/);
  assert.throws(() => changeManualOperation(first, first.operations[0].id, { method: 'GET', path: '//outside' }), /INVALID_OPERATION_PATH/);
  assert.throws(() => changeManualOperation({ ...first, source: { ...first.source, kind: 'openapi' } }, first.operations[0].id), /NOT_MANUAL_INVENTORY/);
  assert.equal(first.operations.length, 2);
});

test('manual management actions are localized, scoped and carry no untrusted payload', () => {
  const inventory = manualInventory([{ method: 'GET', path: '/orders' }]);
  for (const action of ['edit-manual', 'remove-manual']) {
    assert.equal(panelAction({ action }), action);
    assert.equal(panelAction({ action, id: inventory.operations[0].id }), undefined);
  }
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.editManual));
    assert.ok(html.includes(labels.removeManual));
    for (const alternative of [{ ...state, trusted: false }, { ...state, inventory: undefined }, { ...state, inventory: { ...inventory, source: { ...inventory.source, kind: 'openapi' } } }]) {
      const unavailable = renderPanel('a'.repeat(32), labels, alternative);
      assert.ok(!unavailable.includes('id="edit-manual"'));
      assert.ok(!unavailable.includes('id="remove-manual"'));
    }
  }
});
