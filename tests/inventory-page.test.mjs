import assert from 'node:assert/strict';
import test from 'node:test';
import { inventoryPage } from '../packages/extension/src/inventory-page.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';

test('pagination exposes all entries with stable, bounded, non-overlapping pages', () => {
  const entries = Array.from({ length: 205 }, (_, index) => index);
  const pages = [0, 1, 2].map((page) => inventoryPage(entries, page));
  assert.deepEqual(pages.flatMap((page) => page.items), entries);
  assert.deepEqual(pages.map(({ start, end }) => [start, end]), [[1, 100], [101, 200], [201, 205]]);
  assert.deepEqual(pages.map(({ hasPrevious, hasNext }) => [hasPrevious, hasNext]), [[false, true], [true, true], [true, false]]);
});

test('pagination clamps invalid requests and handles empty and exact boundary lists', () => {
  const entries = Array.from({ length: 100 }, (_, index) => index);
  for (const request of [-1, 9, Infinity, NaN, 1.5]) {
    const page = inventoryPage(entries, request);
    assert.equal(page.page, 0);
    assert.equal(page.items.length, 100);
    assert.equal(page.hasNext, false);
    assert.equal(page.hasPrevious, false);
  }
  assert.deepEqual(inventoryPage([], 20), { items: [], page: 0, start: 0, end: 0, total: 0, hasPrevious: false, hasNext: false });
});

test('operation and diagnostic pagination are independent, localized and trusted-only', () => {
  const paths = Object.fromEntries(Array.from({ length: 102 }, (_, i) => ['/operation-' + String(i).padStart(3, '0'), { get: {} }]));
  const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths }), 'contract.json');
  const diagnostics = Array.from({ length: 103 }, (_, i) => ({ code: 'TEST_DIAGNOSTIC', pointer: '/diagnostic-' + String(i).padStart(3, '0') }));
  const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory: { ...inventory, diagnostics }, operationPage: 1, diagnosticPage: 0 };
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes('/operation-101'));
    assert.ok(!html.includes('/operation-000'));
    assert.ok(html.includes('/diagnostic-099'));
    assert.ok(!html.includes('/diagnostic-102'));
    assert.ok(html.includes('id="previous-operations"'));
    assert.ok(!html.includes('id="next-operations"'));
    assert.ok(html.includes('id="next-diagnostics"'));
    assert.ok(html.includes(labels.pageRange.replace('{start}', '101').replace('{end}', '102').replace('{total}', '102')));
    const locked = renderPanel('a'.repeat(32), labels, { ...state, trusted: false });
    assert.ok(!locked.includes('/operation-101'));
    assert.ok(!locked.includes('id="previous-operations"'));
  }
  for (const action of ['previous-operations', 'next-operations', 'previous-diagnostics', 'next-diagnostics']) {
    assert.equal(panelAction({ action }), action);
    assert.equal(panelAction({ action, page: 1000 }), undefined);
  }
});
