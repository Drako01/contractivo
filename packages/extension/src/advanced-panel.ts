import type { Labels } from './labels.ts';
export const advancedActions=['fixture-review','matrix-review','identity-manage','catalog-manage','pagination-review'] as const;
export type AdvancedAction=typeof advancedActions[number];
export function isAdvancedAction(action:unknown):action is AdvancedAction{
  return typeof action==='string'&&(advancedActions as readonly string[]).includes(action);
}
export function renderAdvancedPanel(labels:Labels,e:(value:string)=>string):string{
  const names=[labels.fixtureReview,labels.matrixReview,labels.identityManage,labels.catalogManage,labels.paginationReview];
  return '<section class="panel" aria-labelledby="advanced-title"><h2 id="advanced-title">'+e(labels.advancedTitle)+'</h2><p>'+e(labels.advancedHint)+'</p>'+
    advancedActions.map((action,index)=>'<button type="button" class="secondary" id="'+action+'">'+e(names[index])+'</button> ').join('')+'</section>';
}
