import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { importWorkspaceContract } from '../packages/adapters/src/workspace-contract.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { panelAction, renderPanel } from '../packages/extension/src/panel-html.ts';

const contract = '{"openapi":"3.1.0","paths":{"/orders":{"get":{}}}}';

async function workspace(t) {
  const base = await mkdtemp(join(tmpdir(), 'contractivo-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'project');
  await mkdir(root);
  return { base, root };
}

test('import reads a selected JSON/YAML file and preserves relative provenance', async (t) => {
  const { root } = await workspace(t);
  const json = join(root, 'contract.json');
  const yaml = join(root, 'contract.yaml');
  await writeFile(json, contract);
  await writeFile(yaml, 'openapi: 3.0.3\npaths:\n  /items:\n    get: {}\n');
  const first = await importWorkspaceContract(root, json);
  assert.equal(first.source.path, 'contract.json');
  assert.equal(first.operations[0].path, '/orders');
  assert.equal(first.dialect, '3.1');
  const second = await importWorkspaceContract(root, yaml);
  assert.equal(second.dialect, '3.0');
  assert.equal(second.operations[0].path, '/items');
});

test('import rejects traversal, outside roots, unsupported formats, oversized and malformed UTF-8', async (t) => {
  const { base, root } = await workspace(t);
  const outside = join(base, 'outside.json');
  await writeFile(outside, contract);
  await assert.rejects(importWorkspaceContract(root, outside), /OUTSIDE_WORKSPACE/);
  await assert.rejects(importWorkspaceContract(root, join(root, 'file.txt')), /UNSUPPORTED_FORMAT/);
  const large = join(root, 'large.json');
  await writeFile(large, Buffer.alloc(1024 * 1024 + 1));
  await assert.rejects(importWorkspaceContract(root, large), /DOCUMENT_LIMIT/);
  const invalid = join(root, 'invalid.json');
  await writeFile(invalid, Buffer.from([255, 254]));
  await assert.rejects(importWorkspaceContract(root, invalid), /INVALID_UTF8/);
});

test('import refuses file symlinks and symlinked parent directories', async (t) => {
  const { base, root } = await workspace(t);
  const outside = join(base, 'outside.json');
  await writeFile(outside, contract);
  const link = join(root, 'link.json');
  const parentLink = join(root, 'escape');
  await symlink(outside, link, 'file');
  await symlink(base, parentLink, 'dir');
  await assert.rejects(importWorkspaceContract(root, link), /UNSAFE_SOURCE/);
  await assert.rejects(importWorkspaceContract(root, join(parentLink, 'outside.json')), /UNSAFE_SOURCE/);
});

test('webview accepts import intent only and safely shows inventory without source body', async (t) => {
  const { root } = await workspace(t);
  const file = join(root, 'contract.json');
  await writeFile(file, '{"openapi":"3.1.0","paths":{"/<img>":{"get":{}}},"x-secret":"SENSITIVE_BODY_MARKER"}');
  const inventory = await importWorkspaceContract(root, file);
  assert.equal(panelAction({ action: 'import-contract' }), 'import-contract');
  assert.equal(panelAction({ action: 'import-contract', path: file }), undefined);
  const labels = labelsFor('es');
  const html = renderPanel('a'.repeat(32), labels, { trusted: true, hasWorkspace: true, project: 'local', inventory });
  assert.ok(html.includes('/&lt;img&gt;'));
  assert.ok(!html.includes('/<img>'));
  assert.ok(!html.includes('SENSITIVE_BODY_MARKER'));
  assert.ok(html.includes(inventory.source.sha256));
  const locked = renderPanel('a'.repeat(32), labels, { trusted: false, hasWorkspace: true, project: 'local', inventory });
  assert.ok(!locked.includes(inventory.source.sha256));
});
