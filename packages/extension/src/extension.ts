import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { labelsFor } from './labels.ts';
import { isProjectSelection, renderPanel } from './panel-html.ts';

function localFolders(): readonly vscode.WorkspaceFolder[] {
  if (vscode.env.remoteName) return [];
  return (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === 'file');
}

class ControlCenter implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private selected?: string;
  private selecting = false;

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
      if (this.panel !== panel || !panel.active || !isProjectSelection(message)) return;
      await this.selectProject(panel);
    });
    panel.onDidDispose(() => {
      receiver.dispose();
      if (this.panel === panel) this.panel = undefined;
    });
    this.refresh();
  }

  private async selectProject(panel: vscode.WebviewPanel): Promise<void> {
    if (!vscode.workspace.isTrusted || this.selecting) return;
    const folders = localFolders();
    if (!folders.length) return;
    this.selecting = true;
    try {
      const picked = await vscode.window.showQuickPick(
        folders.map((folder) => ({ label: folder.name, description: folder.uri.fsPath, folder })),
        { placeHolder: labelsFor(vscode.env.language).picker },
      );
      if (!picked || this.panel !== panel || !vscode.workspace.isTrusted) return;
      const uri = picked.folder.uri.toString();
      if (!localFolders().some((folder) => folder.uri.toString() === uri)) return;
      this.selected = uri;
      this.refresh();
    } finally {
      this.selecting = false;
    }
  }

  refresh(): void {
    const folders = localFolders();
    const project = folders.find((folder) => folder.uri.toString() === this.selected);
    if (!project || !vscode.workspace.isTrusted) this.selected = undefined;
    if (!this.panel) return;
    this.panel.webview.html = renderPanel(randomBytes(16).toString('hex'), labelsFor(vscode.env.language), {
      trusted: vscode.workspace.isTrusted,
      hasWorkspace: folders.length > 0,
      project: project?.name,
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
  // onView activation can happen after the view has already become visible.
  if (launcher.visible) center.show();
}
