/**
 * Theme-aware presentation. Brand accents decorate; VS Code theme tokens
 * control readable content and semantic status. No external assets or script.
 */
export const CONTROL_CENTER_STYLE = `
*{box-sizing:border-box}
:root{color-scheme:light dark;--ink:var(--vscode-foreground,#e6edf5);--muted:var(--vscode-descriptionForeground,#a6b5c5);--surface:var(--vscode-editorWidget-background,#18232f);--line:var(--vscode-contrastBorder,var(--vscode-widget-border,#596675));--accent:#a594ff;--teal:#36d4c4;--primary:#6250b8;--primary-hover:#5140a4;--primary-text:#fff;--focus:var(--vscode-focusBorder,#a594ff)}
body.vscode-light,body.vscode-high-contrast-light{color-scheme:light;--surface:var(--vscode-editorWidget-background,#f4f7fa);--ink:var(--vscode-foreground,#12212d);--muted:var(--vscode-descriptionForeground,#475c70);--line:var(--vscode-contrastBorder,var(--vscode-widget-border,#768392));--accent:#6250b8;--teal:#087f75}
body.vscode-high-contrast,body.vscode-high-contrast-light{--accent:var(--vscode-foreground);--teal:var(--vscode-foreground);--primary:var(--vscode-button-background);--primary-hover:var(--vscode-button-hoverBackground);--primary-text:var(--vscode-button-foreground);--line:var(--vscode-contrastBorder,var(--vscode-foreground))}
body{margin:0;color:var(--ink);background:var(--vscode-editor-background,#101820);font-family:var(--vscode-font-family,Segoe UI,sans-serif);font-size:var(--vscode-font-size,14px);line-height:1.55;-webkit-font-smoothing:antialiased}
main{max-width:1180px;margin:auto;padding:clamp(12px,3vw,32px);min-width:0}
header{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:18px;padding:16px 0}
header h1{flex:1;min-width:min(100%,180px);overflow-wrap:anywhere}
h1{font-size:clamp(24px,3vw,32px);line-height:1.2;margin:0;font-weight:700;letter-spacing:-.025em}
h2{display:flex;align-items:center;gap:12px;font-size:1.4em;margin:0 0 10px;line-height:1.3;font-weight:650;overflow-wrap:anywhere}
h3{font-size:1.15em}p{margin:0 0 12px;color:var(--muted);overflow-wrap:anywhere}
.mark{width:48px;height:48px;flex:none}.tag{border:1px solid var(--line);border-radius:999px;padding:5px 12px;overflow-wrap:anywhere;max-width:100%;font-weight:600}
.hero,.panel{position:relative;border:1px solid var(--line);border-radius:14px;padding:clamp(16px,2.5vw,24px);margin-bottom:16px;min-width:0;background:var(--surface);background:linear-gradient(120deg,color-mix(in srgb,var(--accent) 7%,var(--surface)),var(--surface) 65%);box-shadow:0 8px 24px -20px #0008}
.hero{border-inline-start:4px solid var(--accent);background:linear-gradient(115deg,color-mix(in srgb,var(--accent) 15%,var(--surface)),var(--surface) 75%)}
.eyebrow{font-size:.86em;font-weight:700;letter-spacing:.08em;color:var(--accent)}
.ui-icon{width:19px;height:19px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
h2>.ui-icon{width:36px;height:36px;padding:8px;border-radius:10px;color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent);border:1px solid color-mix(in srgb,var(--accent) 45%,var(--line))}
section[aria-labelledby="environment"] h2>.ui-icon,section[aria-labelledby="scenario-title"] h2>.ui-icon{color:var(--teal);background:color-mix(in srgb,var(--teal) 12%,transparent);border-color:color-mix(in srgb,var(--teal) 45%,var(--line))}
button{font:inherit;display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:44px;max-width:100%;padding:9px 15px;margin:4px 6px 4px 0;border:1px solid var(--line);border-radius:9px;color:var(--primary-text);background:var(--primary);cursor:pointer;white-space:normal;overflow-wrap:anywhere;font-weight:650;text-align:start;vertical-align:middle;transition:background-color .12s ease,box-shadow .12s ease}
button:hover:enabled{background:var(--primary-hover);box-shadow:0 2px 8px #0003}
button.secondary{background:var(--surface);color:var(--ink);border-color:var(--line);font-weight:550}
button.secondary:hover:enabled{background:var(--vscode-list-hoverBackground,#465368)}
body.vscode-light button.secondary:hover:enabled{background:var(--vscode-list-hoverBackground,#dce5ee)}
button#configure-environment,button#scenario-review,button#fixture-review,button#build-plan:only-of-type,button#evidence-import:only-of-type{background:var(--primary);color:var(--primary-text);font-weight:650}
button#configure-environment:hover,button#scenario-review:hover,button#fixture-review:hover,button#build-plan:only-of-type:hover,button#evidence-import:only-of-type:hover{background:var(--primary-hover)}
button:disabled{opacity:.55;cursor:not-allowed}button:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--focus);outline-offset:3px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px;margin:0 0 10px}dl>div{min-width:0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--line) 65%,transparent);border-radius:9px}dt{color:var(--muted);font-size:.88em}dd{margin:2px 0 0;overflow-wrap:anywhere;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}.grid .panel{margin:0}.grid p{margin:0}
.entries{list-style:none;margin:0 0 10px;padding:0}.entries li{padding:10px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}.entries code{white-space:normal;overflow-wrap:anywhere}summary{cursor:pointer;color:var(--ink);padding:6px 0}
nav.panel{display:flex;flex-wrap:wrap;gap:6px;padding:8px;background:var(--surface)}.jump{display:inline-flex;gap:6px;align-items:center;color:var(--ink);padding:8px 11px;min-height:36px;text-decoration:none;border:1px solid transparent;border-radius:8px;overflow-wrap:anywhere}.jump:hover{background:var(--vscode-list-hoverBackground,var(--surface));border-color:var(--line)}.jump .ui-icon{width:16px;height:16px}
section:target{scroll-margin-top:12px;border-color:var(--focus)}[role="status"]{border:1px solid var(--line);border-radius:9px;padding:8px 12px;color:var(--ink);background:color-mix(in srgb,var(--accent) 7%,var(--surface))}
[role="alert"]{border-inline-start:3px solid var(--vscode-errorForeground,#ef7777);padding:10px 12px;color:var(--vscode-errorForeground,#ef7777);background:var(--surface)}
.section-art{display:none;pointer-events:none}
@media(min-width:900px){section.feature-card{padding-inline-end:170px}.section-art{display:block;position:absolute;right:22px;top:50%;transform:translateY(-50%);width:122px;height:122px;color:var(--accent);opacity:.8}.section-art .ui-icon{width:64px;height:64px;position:absolute;left:29px;top:24px;padding:12px;border:1px solid currentColor;border-radius:18px;background:color-mix(in srgb,var(--accent) 10%,var(--surface));box-shadow:0 12px 28px -10px currentColor}.section-art:after{content:"";position:absolute;inset:auto 8px 10px;height:16px;border:1px solid color-mix(in srgb,var(--accent) 40%,transparent);border-radius:50%;background:color-mix(in srgb,var(--accent) 9%,transparent)}}
@media(max-width:480px){header{gap:10px}button{width:100%;margin-right:0;justify-content:flex-start}h2{font-size:1.25em}.hero,.panel{padding:14px}.jump{padding:6px 8px}}
body.vscode-high-contrast .hero,body.vscode-high-contrast .panel,body.vscode-high-contrast-light .hero,body.vscode-high-contrast-light .panel{background:var(--surface);box-shadow:none}body.vscode-high-contrast .section-art,body.vscode-high-contrast-light .section-art{display:none}body.vscode-high-contrast section.feature-card,body.vscode-high-contrast-light section.feature-card{padding-inline-end:clamp(16px,2.5vw,24px)}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
footer{margin-top:24px;color:var(--muted)}
`;
