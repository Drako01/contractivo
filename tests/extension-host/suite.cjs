const assert = require('node:assert/strict');
const vscode = require('vscode');
const { setTimeout: delay } = require('node:timers/promises');

const title = 'Contractivo Control Center';
const command = 'contractivo.openControlCenter';
const tabs = () => vscode.window.tabGroups.all.flatMap((group) => group.tabs)
  .filter((tab) => tab.label === title);

async function until(description, predicate) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = predicate();
    if (result) return result;
    await delay(100);
  }
  throw new Error('Timed out waiting for ' + description);
}

exports.run = async function run() {
  const trusted = process.env.CONTRACTIVO_EXPECT_TRUSTED === 'true';
  assert.equal(vscode.workspace.isTrusted, trusted);
  const extension = vscode.extensions.getExtension('armotusitio.contractivo');
  assert.ok(extension, 'Contractivo development extension not found');
  await extension.activate();
  assert.ok((await vscode.commands.getCommands(true)).includes(command));

  await vscode.commands.executeCommand(command);
  const first = await until('central control center', () => tabs()[0]);
  assert.ok(first.input instanceof vscode.TabInputWebview);
  assert.equal(first.group.viewColumn, vscode.ViewColumn.One);
  assert.equal(tabs().length, 1);

  await vscode.commands.executeCommand(command);
  await until('focused control center', () => vscode.window.tabGroups.activeTabGroup.activeTab?.label === title);
  assert.equal(tabs().length, 1, 'opening twice must not duplicate the panel');

  assert.equal(await vscode.window.tabGroups.close(tabs()[0]), true);
  await until('closed control center', () => tabs().length === 0);
  await vscode.commands.executeCommand(command);
  const reopened = await until('reopened control center', () => tabs()[0]);
  assert.ok(reopened.input instanceof vscode.TabInputWebview);
  assert.equal(reopened.group.viewColumn, vscode.ViewColumn.One);
  assert.equal(tabs().length, 1);
  await vscode.window.tabGroups.close(reopened);
  await until('closed before launcher', () => tabs().length === 0);
  const launcher = 'workbench.view.extension.contractivo';
  await vscode.commands.executeCommand('workbench.view.explorer');
  await vscode.commands.executeCommand(launcher);
  const launched = await until('launcher opens central tab', () => tabs()[0]);
  assert.ok(launched.input instanceof vscode.TabInputWebview);
  assert.equal(launched.group.viewColumn, vscode.ViewColumn.One);
  assert.equal(tabs().length, 1);
  await vscode.commands.executeCommand('workbench.view.explorer');
  await vscode.commands.executeCommand(launcher);
  await until('launcher re-focuses central tab', () => vscode.window.tabGroups.activeTabGroup.activeTab?.label === title);
  assert.equal(tabs().length, 1, 'returning to launcher must not duplicate the panel');
  await vscode.window.tabGroups.close(launched);
  console.log('Contractivo launcher smoke PASS: trusted=' + trusted);
  console.log('Contractivo host smoke PASS: VS Code ' + vscode.version + ', trusted=' + trusted);
};
