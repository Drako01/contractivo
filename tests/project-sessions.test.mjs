import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';

const firstRoot = 'file:///fixture/first';
const secondRoot = 'file:///fixture/second';
const inventory = (path) => manualInventory([{ method: 'GET', path }]);

test('project snapshots are isolated and restored only when their root is explicitly selected', () => {
  const sessions = new ProjectSessions();
  sessions.reconcile([firstRoot, secondRoot], true);
  assert.equal(sessions.selected, undefined);
  sessions.select(firstRoot);
  const first = inventory('/first');
  sessions.inventory = first;
  sessions.select(secondRoot);
  assert.equal(sessions.inventory, undefined);
  const second = inventory('/second');
  sessions.inventory = second;
  sessions.select(firstRoot);
  assert.equal(sessions.inventory, first);
  sessions.inventory = undefined;
  sessions.select(secondRoot);
  assert.equal(sessions.inventory, second);
  sessions.select(firstRoot);
  assert.equal(sessions.inventory, undefined);
});

test('removed roots are purged, even if they are later re-added', () => {
  const sessions = new ProjectSessions();
  sessions.reconcile([firstRoot, secondRoot], true);
  sessions.select(firstRoot);
  sessions.inventory = inventory('/first');
  sessions.select(secondRoot);
  const second = inventory('/second');
  sessions.inventory = second;
  sessions.reconcile([secondRoot], true);
  assert.equal(sessions.inventory, second);
  assert.throws(() => sessions.select(firstRoot), /PROJECT_NOT_AVAILABLE/);
  sessions.reconcile([firstRoot, secondRoot], true);
  sessions.select(firstRoot);
  assert.equal(sessions.inventory, undefined);
  sessions.reconcile([secondRoot], true);
  assert.equal(sessions.selected, undefined);
});

test('loss of trust clears all sessions and prevents new selection or writes', () => {
  const sessions = new ProjectSessions();
  sessions.reconcile([firstRoot, secondRoot], true);
  sessions.select(firstRoot);
  sessions.inventory = inventory('/first');
  sessions.select(secondRoot);
  sessions.inventory = inventory('/second');
  sessions.reconcile([firstRoot, secondRoot], false);
  assert.equal(sessions.selected, undefined);
  assert.equal(sessions.inventory, undefined);
  assert.throws(() => sessions.select(firstRoot), /PROJECT_NOT_AVAILABLE/);
  sessions.inventory = inventory('/ignored');
  sessions.reconcile([firstRoot, secondRoot], true);
  sessions.select(firstRoot);
  assert.equal(sessions.inventory, undefined);
  sessions.select(secondRoot);
  assert.equal(sessions.inventory, undefined);
});
