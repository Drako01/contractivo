import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { isProjectSelection, renderPanel } from '../packages/extension/src/panel-html.ts';

const nonce = 'a'.repeat(32);
const manifest = JSON.parse(readFileSync(new URL('../packages/extension/package.json', import.meta.url), 'utf8'));

test('manifest uses a launcher, not a sidebar webview, and declares limited trust', () => {
  assert.equal(manifest.contributes.viewsContainers.activitybar[0].id, 'contractivo');
  assert.equal(manifest.contributes.views.contractivo[0].id, 'contractivo.launcher');
  assert.equal(manifest.contributes.views.contractivo[0].type, undefined);
  assert.equal(manifest.capabilities.untrustedWorkspaces.supported, 'limited');
});

test('central panel renders locale, trust and contextual action without raw HTML injection', () => {
  const project = '<img src=x onerror=alert(1)>';
  for (const [locale, language] of [['en', 'en'], ['es-AR', 'es'], ['pt-BR', 'pt-BR']]) {
    const labels = labelsFor(locale);
    const html = renderPanel(nonce, labels, { trusted: true, hasWorkspace: true, project });
    assert.ok(html.includes('<html lang="' + language + '">'));
    assert.ok(html.includes(labels.change));
    assert.ok(html.includes('&lt;img'));
    assert.ok(!html.includes(project));
    assert.ok(html.includes('default-src &apos;none&apos;'));
    assert.ok(html.includes('script nonce="' + nonce + '"'));
    const locked = renderPanel(nonce, labels, { trusted: false, hasWorkspace: true, project });
    assert.ok(locked.includes(labels.lockedTitle));
    assert.ok(!locked.includes('&lt;img'));
    assert.ok(!locked.includes('id="select"'));
  }
  assert.throws(() => renderPanel('bad', labelsFor('en'), { trusted: true, hasWorkspace: true }), /INVALID_NONCE/);
});

test('bridge permits only one explicit project-selection message', () => {
  assert.equal(isProjectSelection({ action: 'select-project' }), true);
  for (const value of [null, [], {}, { action: 'run' }, { action: 'select-project', path: '../secret' }]) {
    assert.equal(isProjectSelection(value), false);
  }
});

test('three catalogs expose the same UI keys', () => {
  const keys = Object.keys(labelsFor('en')).sort();
  assert.deepEqual(Object.keys(labelsFor('es-AR')).sort(), keys);
  assert.deepEqual(Object.keys(labelsFor('pt-BR')).sort(), keys);
});
