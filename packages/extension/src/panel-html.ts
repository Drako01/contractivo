import type { Labels } from './labels.ts';

export type PanelState = Readonly<{
  trusted: boolean;
  hasWorkspace: boolean;
  project?: string;
}>;

export function isProjectSelection(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const fields = Object.keys(value);
  return fields.length === 1 && fields[0] === 'action' &&
    (value as Record<string, unknown>).action === 'select-project';
}

function escape(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function renderPanel(nonce: string, labels: Labels, state: PanelState): string {
  if (!/^[a-f0-9]{32}$/u.test(nonce)) throw new Error('INVALID_NONCE');
  const e = escape;
  const selected = state.trusted ? state.project : undefined;
  const title = !state.trusted ? labels.lockedTitle : !state.hasWorkspace
    ? labels.openFolder : selected ? labels.readyTitle : labels.selectTitle;
  const hint = !state.trusted ? labels.lockedHint : !state.hasWorkspace
    ? labels.openHint : selected ? labels.readyHint : labels.selectHint;
  const action = state.trusted && state.hasWorkspace
    ? '<button type="button" id="select">' + e(selected ? labels.change : labels.pick) + '</button>' : '';
  return '<!doctype html><html lang="' + e(labels.lang) + '"><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;nonce-' + nonce + '&apos;; script-src &apos;nonce-' + nonce + '&apos;;">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + e(labels.title) + '</title><style nonce="' + nonce + '">' +
    ':root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);line-height:1.6}main{max-width:1000px;margin:auto;padding:clamp(16px,4vw,40px)}header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}h1{font-size:clamp(24px,4vw,32px);line-height:1.2;margin:0}h2{font-size:20px;margin:0 0 8px}p{margin:0 0 12px;color:var(--vscode-descriptionForeground);overflow-wrap:anywhere}.mark{width:42px;height:42px;flex:none}.tag{border:1px solid var(--vscode-contrastBorder,var(--vscode-widget-border,#777));border-radius:20px;padding:3px 10px;overflow-wrap:anywhere}.hero,.panel{border:1px solid var(--vscode-contrastBorder,var(--vscode-widget-border,#777));border-radius:12px;padding:clamp(16px,3vw,28px);margin-bottom:20px}.hero{background:var(--vscode-sideBar-background,var(--vscode-editor-background));border-inline-start:4px solid var(--vscode-focusBorder)}.eyebrow{font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--vscode-foreground)}button{font:inherit;min-height:44px;max-width:100%;padding:8px 16px;border:1px solid var(--vscode-contrastBorder,transparent);border-radius:6px;color:var(--vscode-button-foreground);background:var(--vscode-button-background);cursor:pointer;white-space:normal}button:hover{background:var(--vscode-button-hoverBackground)}button:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:3px}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:16px;margin:0}dt{color:var(--vscode-descriptionForeground);font-size:12px}dd{margin:0;overflow-wrap:anywhere;font-weight:600}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}.grid .panel{margin:0}.grid p{margin:0}footer{margin-top:24px;color:var(--vscode-descriptionForeground)}' +
    '</style></head><body><main><header><svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><rect x="2" y="2" width="96" height="96" rx="22" fill="#14212D"/><path d="M37 23L20 50L37 77M63 23L80 50L63 77" fill="none" stroke="#36D4C4" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 50L46 60L66 40" fill="none" stroke="#A594FF" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><h1>Contractivo</h1><span class="tag">' + e(selected ?? labels.none) + '</span></header>' +
    '<section class="hero" aria-labelledby="next"><p class="eyebrow">' + e(labels.eyebrow) + '</p><h2 id="next">' + e(title) + '</h2><p>' + e(hint) + '</p>' + action + '</section>' +
    '<section class="panel" aria-labelledby="overview"><h2 id="overview">' + e(labels.overview) + '</h2><dl><div><dt>' + e(labels.project) + '</dt><dd>' + e(selected ?? labels.none) + '</dd></div><div><dt>' + e(labels.trust) + '</dt><dd>' + e(state.trusted ? labels.trusted : labels.restricted) + '</dd></div></dl></section>' +
    '<div class="grid"><section class="panel"><h2>' + e(labels.privacy) + '</h2><p>' + e(labels.privacyHint) + '</p></section><section class="panel"><h2>' + e(labels.scope) + '</h2><p>' + e(labels.scopeHint) + '</p></section></div><footer>ArmoTuSitio · Contractivo</footer></main>' +
    '<script nonce="' + nonce + '">const api=acquireVsCodeApi();document.getElementById("select")?.addEventListener("click",()=>api.postMessage({action:"select-project"}));</script></body></html>';
}
