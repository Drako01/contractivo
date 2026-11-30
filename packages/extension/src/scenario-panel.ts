import type { Labels } from './labels.ts';
import type { ScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
export type ScenarioSummary = Readonly<{ imported: boolean; exitCode: number; steps: number; omitted: number; outcomes: readonly Readonly<{ index:number; outcome:string }>[] }>;
export function summarizeScenario(report: ScenarioEvidence, imported = false): ScenarioSummary {
  return Object.freeze({imported,exitCode:report.exitCode,steps:report.steps.length,omitted:report.omitted.length,
    outcomes:Object.freeze(report.steps.map(row=>Object.freeze({index:row.index,outcome:row.outcome})))});
}
export function renderScenarioSection(labels:Labels, state:ScenarioSummary|undefined, e:(value:string)=>string):string {
  const button=(id:string,label:string)=>'<button type="button" class="secondary" id="'+id+'">'+e(label)+'</button> ';
  return '<section class="panel" aria-labelledby="scenario-title"><h2 id="scenario-title">'+e(labels.scenarioTitle)+'</h2><p>'+e(labels.scenarioHint)+'</p>'+
    button('scenario-review',labels.scenarioReview)+button('scenario-import',labels.scenarioImport)+
    (state?'<p role="status">'+e(state.imported ? labels.evidenceImportedSource : labels.evidenceLocalSource)+' · '+e(labels.scenarioExit)+': '+state.exitCode+' · '+e(labels.scenarioSteps)+': '+state.steps+' · '+e(labels.scenarioOmitted)+': '+state.omitted+
      '</p><ul class="entries">'+state.outcomes.map(row=>'<li>'+e(labels.scenarioStep)+' '+row.index+' · '+e(row.outcome)+'</li>').join('')+'</ul>'+
      button('scenario-export',labels.evidenceExport)+button('scenario-clear',labels.scenarioClear):'<p>'+e(labels.scenarioEmpty)+'</p>')+'</section>';
}
