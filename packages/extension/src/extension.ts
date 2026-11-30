import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { importWorkspaceContract } from '../../adapters/src/workspace-contract.ts';
import type { Inventory } from '../../adapters/src/openapi-json.ts';
import { labelsFor } from './labels.ts';
import { panelAction, renderPanel } from './panel-html.ts';

function localFolders(): readonly vscode.WorkspaceFolder[] {
  if (vscode.env.remoteName) return [];
  return (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === 'file');
}

class ControlCenter implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private selected?: string;
  private busy = false;
  private inventory?: Inventory;
  private importFailed = false;

  show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      return;
    }
    const labels = labelsFor(vscode.env.language);
    const panel = vscode.window.createWebviewPanel(
      'contractivo.controlCenter', labels.title, vscode.ViewColumn.One,
      { enableScripts: true, localResourceRoots: [] },
    );
    this.panel = panel;
    const receiver = panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (this.panel !== panel || !panel.active || !vscode.workspace.isTrusted || this.busy) return;
      const action = panelAction(message);
      if (!action) return;
      this.busy = true;
      try {
        if (action === 'select-project') await this.selectProject(panel);
        else await this.importContract(panel);
      } finally {
        this.busy = false;
        this.refresh();
      }
    });
    panel.onDidDispose(() => {
      receiver.dispose();
      if (this.panel === panel) this.panel = undefined;
    });
    this.refresh();
  }

  private async selectProject(panel: vscode.WebviewPanel): Promise<void> {
    const folders = localFolders();
    if (!folders.length) return;
    const picked = await vscode.window.showQuickPick(
      folders.map((folder) => ({ label: folder.name, description: folder.uri.fsPath, folder })),
      { placeHolder: labelsFor(vscode.env.language).picker },
    );
    if (!picked || this.panel !== panel || !vscode.workspace.isTrusted) return;
    const uri = picked.folder.uri.toString();
    if (!localFolders().some((folder) => folder.uri.toString() === uri)) return;
    if (this.selected !== uri) {
      this.inventory = undefined;
      this.importFailed = false;
    }
    this.selected = uri;
  }

  private async importContract(panel: vscode.WebviewPanel): Promise<void> {
    const project = localFolders().find((folder) => folder.uri.toString() === this.selected);
    if (!project || !vscode.workspace.isTrusted) return;
    const root = project.uri.toString();
    const picked = await vscode.window.showOpenDialog({
      defaultUri: project.uri,
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { OpenAPI: ['json', 'yaml', 'yml'] },
      openLabel: labelsFor(vscode.env.language).importContract,
    });
    if (!picked?.length || picked[0].scheme !== 'file' || !this.isCurrent(panel, root)) return;
    this.importFailed = false;
    try {
      const inventory = await importWorkspaceContract(project.uri.fsPath, picked[0].fsPath);
      if (!this.isCurrent(panel, root)) return;
      this.inventory = inventory;
    } catch {
      if (!this.isCurrent(panel, root)) return;
      // Do not expose filesystem paths, raw input or parser exception text.
      this.importFailed = true;
    }
  }

  private isCurrent(panel: vscode.WebviewPanel, root: string): boolean {
    return this.panel === panel && vscode.workspace.isTrusted && this.selected === root &&
      localFolders().some((folder) => folder.uri.toString() === root);
  }

  refresh(): void {
    const folders = localFolders();
    const project = folders.find((folder) => folder.uri.toString() === this.selected);
    if (!project || !vscode.workspace.isTrusted) {
      this.selected = undefined;
      this.inventory = undefined;
      this.importFailed = false;
    }
    if (!this.panel) return;
    this.panel.webview.html = renderPanel(randomBytes(16).toString('hex'), labelsFor(vscode.env.language), {
      trusted: vscode.workspace.isTrusted,
      hasWorkspace: folders.length > 0,
      project: project?.name,
      inventory: this.inventory,
      importFailed: this.importFailed,
    });
  }

  dispose(): void {
    this.panel?.dispose();
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const center = new ControlCenter();
  const launcher = vscode.window.createTreeView('contractivo.launcher', {
    treeDataProvider: {
      getTreeItem: (item: vscode.TreeItem) => item,
      getChildren: () => [],
    },
  });
  context.subscriptions.push(
    center,
    launcher,
    vscode.commands.registerCommand('contractivo.openControlCenter', () => center.show()),
    launcher.onDidChangeVisibility(({ visible }) => { if (visible) center.show(); }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => center.refresh()),
    vscode.workspace.onDidGrantWorkspaceTrust(() => center.refresh()),
  );
  if (launcher.visible) center.show();
}
