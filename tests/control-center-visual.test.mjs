import assert from 'node:assert/strict';
import test from 'node:test';
import { renderPanel,panelAction } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { CONTROL_CENTER_STYLE } from '../packages/extension/src/control-center-style.ts';
const nonce='c'.repeat(32);
test('visual refresh preserves real native action intents and localized accessible labels',()=>{
 for(const locale of ['en','es-AR','pt-BR']){
  const labels=labelsFor(locale);const html=renderPanel(nonce,labels,{trusted:true,hasWorkspace:true,project:'demo'});
  assert.ok(html.includes('<h1>'+labels.title+'</h1>'));
  for(const id of ['import','configure-environment','scenario-review','fixture-review','identity-manage']){
   assert.equal((html.match(new RegExp('id="'+id+'"','g'))??[]).length,1);
   assert.match(html,new RegExp('<button[^>]*id="'+id+'"[^>]*><svg class="ui-icon"[^>]*aria-hidden="true"'));
  }
  assert.ok(html.includes('aria-labelledby="environment"'));
  assert.ok(html.includes('feature-card'));
  assert.equal(panelAction({action:'fixture-review'}),'fixture-review');
  assert.equal(panelAction({action:'fixture-review',extra:true}),undefined);
  const locked=renderPanel(nonce,labels,{trusted:false,hasWorkspace:true,project:'demo'});
  assert.ok(!locked.includes('id="configure-environment"'));
 }
});
test('visual tokens provide clear buttons, focus, narrow layouts and high contrast without remote resources',()=>{
 for(const fragment of ['min-height:44px','button.secondary','--primary:#6250b8','border:1px solid var(--line)','focus-visible','max-width:480px','prefers-reduced-motion','vscode-high-contrast-light'])assert.ok(CONTROL_CENTER_STYLE.includes(fragment));
 assert.ok(!CONTROL_CENTER_STYLE.includes('url('));
 assert.ok(!CONTROL_CENTER_STYLE.includes('@import'));
});
