/** Closed set of decorative, local SVG paths. No remote fonts or assets. */
const paths = {
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
  folder: '<path d="M3 7h7l2 2h9v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  server: '<rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 7h.01M7 17h.01M12 7h5M12 17h5"/>',
  shield: '<path d="M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7z"/><path d="m8 12 3 3 5-6"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  check: '<path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="10"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M2 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3M16 5a3 3 0 0 1 0 6m3 3a4 4 0 0 1 3 4v3"/>',
  edit: '<path d="m4 16 12-12 4 4L8 20H4zM13 7l4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  flask: '<path d="M9 3h6M10 3v7l-6 9a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 15h10"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/>',
  chart: '<path d="M4 4v16h16M8 15l4-5 4 3 4-7"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
} as const;
type Icon = keyof typeof paths;
const sectionIcons: Readonly<Record<string,Icon>> = {next:'arrow',overview:'list',environment:'server',preview:'code',plan:'shield',observation:'chart','contract-title':'file',operations:'code',diagnostics:'list','scenario-title':'play','advanced-title':'shield','evidence-title':'chart',getting:'check'};
const artSections = new Set(['getting','environment','scenario-title','advanced-title']);
const actionIcons: Readonly<Record<string,Icon>> = {select:'folder',import:'upload',manual:'plus','configure-environment':'server','manage-environments':'folder','scenario-review':'play','scenario-import':'upload','fixture-review':'flask','matrix-review':'shield','identity-manage':'users','catalog-manage':'list','pagination-review':'list','collection-import':'upload','consumer-check':'check','consumer-review':'play','negative-generate':'flask','evidence-exchange':'download','run-plan':'play','approve-plan':'shield','build-plan':'list','preview-request':'code','evidence-compare':'chart','evidence-baseline':'check'};
function svg(icon: Icon): string {
  return '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+paths[icon]+'</svg>';
}
function actionIcon(id: string): Icon {
  return actionIcons[id] ?? (/clear|remove|revoke/.test(id)?'close':/export/.test(id)?'download':/import/.test(id)?'upload':/configure|edit/.test(id)?'edit':'arrow');
}
/**
 * Enhance only renderer-owned markup. All user-controlled text was escaped
 * before this step; no attributes or bridge actions are derived from it.
 */
export function decorateControlCenter(html: string): string {
  return html
    .replace(/<button type="button"[^>]* id="([a-z-]+)"[^>]*>/gu,(tag,id:string)=>tag+svg(actionIcon(id)))
    .replace(/<h2 id="([a-z-]+)">/gu,(tag,id:string)=>tag+svg(sectionIcons[id]??'list'))
    .replace(/<a class="jump" href="#([a-z-]+)">/gu,(tag,id:string)=>tag+svg(sectionIcons[id]??'list'))
    .replace(/<section class="panel" aria-labelledby="([a-z-]+)">/gu,(tag,id:string)=>artSections.has(id)?'<section class="panel feature-card" aria-labelledby="'+id+'"><span class="section-art" aria-hidden="true">'+svg(sectionIcons[id]??'list')+'</span>':tag);
}
