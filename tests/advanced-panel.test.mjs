import assert from 'node:assert/strict';
import test from 'node:test';
import { labelsFor } from '../packages/extension/src/labels.ts';
import { renderAdvancedPanel,advancedActions,isAdvancedAction } from '../packages/extension/src/advanced-panel.ts';
import { renderPanel,panelAction } from '../packages/extension/src/panel-html.ts';
test('advanced actions are localized, explicit, and absent from restricted workspaces',()=>{
  for(const language of ['en','es','pt-BR']){
    const labels=labelsFor(language),html=renderAdvancedPanel(labels,value=>value);
    assert.ok(html.includes(labels.fixtureReview));assert.ok(html.includes(labels.matrixReview));assert.ok(html.includes(labels.identityManage));assert.ok(html.includes(labels.catalogManage));
    for(const action of advancedActions){assert.ok(html.includes('id="'+action+'"'));assert.equal(panelAction({action}),action);assert.equal(isAdvancedAction(action),true);}
    const nonce='b'.repeat(32);
    const restricted=renderPanel(nonce,labels,{trusted:false,hasWorkspace:true,roots:['/fixture']});
    assert.ok(!restricted.includes('id="identity-manage"'));
  }
  assert.equal(isAdvancedAction('arbitrary-command'),false);
});
