import { resolve } from 'node:path';
import { importEvidenceFile } from '../../adapters/src/evidence-validation.ts';
import { importScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import type { ScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import { regressionGate, regressionRows } from '../../core/src/regression-gate.ts';
import type { RegressionRow } from '../../core/src/regression-gate.ts';
import { prepareCliConfig, cliExecutionPlan, workspaceRelative } from './config.ts';
import { prepareScenario } from './scenario.ts';
import type { PreparedScenario } from './scenario.ts';
import type { CliIO } from './commands.ts';
function timestamp(raw: string | undefined): number {
  if(!raw || !/^(?:0|[1-9]\d{0,15})$/u.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('INVALID_REVIEW_TIME');
  return Number(raw);
}
function variantIndex(plan:PreparedScenario['steps'][number],evidence:ScenarioEvidence['steps'][number]['evidence']):number{
  if(!evidence)return -1;
  if(plan.variants)return plan.variants.findIndex(variant=>variant.plan.sha256===evidence.planSha256);
  return plan.plan.sha256===evidence.planSha256?0:-1;
}
function dynamicEquivalent(a:ScenarioEvidence,b:ScenarioEvidence,ap:PreparedScenario,bp:PreparedScenario):boolean{
  if(a.schemaVersion!==b.schemaVersion||a.schemaVersion!==ap.schemaVersion||b.schemaVersion!==bp.schemaVersion)return false;
  if(a.schemaVersion===1)return true;
  for(const [i,step] of ap.steps.entries()){
    if(step.variants&&(variantIndex(step,a.steps[i]?.evidence)<0||variantIndex(step,a.steps[i]?.evidence)!==variantIndex(bp.steps[i],b.steps[i]?.evidence)))return false;
    const rule=step.selected.step.capture;
    if(rule&&rule.allowed.length>1){
      const consumer=ap.steps.findIndex(candidate=>candidate.selected.step.bind?.variable===rule.name);
      if(consumer<0||variantIndex(ap.steps[consumer],a.steps[consumer]?.evidence)<0||variantIndex(ap.steps[consumer],a.steps[consumer]?.evidence)!==variantIndex(bp.steps[consumer],b.steps[consumer]?.evidence))return false;
    }
  }
  return true;
}
function matches(report: ScenarioEvidence, plan: PreparedScenario): boolean {
  return report.planSha256===plan.sha256 && report.startedAt>=plan.createdAt && report.startedAt<plan.expiresAt &&
    JSON.stringify(report.omitted)===JSON.stringify(plan.omitted) && report.steps.length===plan.steps.length &&
    report.steps.every((row,i)=>row.index===plan.steps[i].selected.index && (!row.evidence ||
      (variantIndex(plan.steps[i],row.evidence)>=0 && row.evidence.method===plan.steps[i].plan.request.method &&
       row.evidence.contractSha256===plan.steps[i].plan.request.contractSha256)));
}
/** Offline verification against current exact reviewed input files. Imported digests are not signatures. */
export async function compareCommand(command: string, values: ReadonlyMap<string,string>, root: string, io: CliIO, signal: AbortSignal): Promise<number> {
  const fail=(code:number,reason:string)=>{io.stderr('Contractivo: '+reason+'\n');return code;};
  if(!values.has('trust-report') || !values.has('equivalent-fixture')) return fail(4,'EXPLICIT_COMPARISON_ATTESTATION_REQUIRED');
  const baseline=values.get('baseline'), current=values.get('current'), config=values.get('config');
  if(!workspaceRelative(baseline)||!workspaceRelative(current)||!workspaceRelative(config)||baseline===current) return fail(2,'INVALID_COMPARISON_PATH');
  let rows: readonly RegressionRow[];
  try {
    const beforeAt=timestamp(values.get('baseline-created-at')), afterAt=timestamp(values.get('current-created-at'));
    if(command==='scenario-compare'||command==='consumer-compare'){
      const consumer=command==='consumer-compare', filter={step:values.get('step'),operation:values.get('operation')};
      const [a,b,ap,bp]=await Promise.all([importScenarioEvidence(root,resolve(root,baseline)),importScenarioEvidence(root,resolve(root,current)),
        prepareScenario(root,config,values.get('tag'),beforeAt,consumer,filter),prepareScenario(root,config,values.get('tag'),afterAt,consumer,filter)]);
      const equivalent=a.runId!==b.runId && matches(a,ap) && matches(b,bp) &&
        ap.configSha256===bp.configSha256 && JSON.stringify(ap.omitted)===JSON.stringify(bp.omitted) &&
        ap.steps.length===bp.steps.length && dynamicEquivalent(a,b,ap,bp) && ap.steps.every((step,i)=>step.selected.index===bp.steps[i].selected.index &&
          step.prepared.configSha256===bp.steps[i].prepared.configSha256 && step.plan.request.contractSha256===bp.steps[i].plan.request.contractSha256);
      rows=a.steps.flatMap<RegressionRow>((step,i)=>{
        const next=b.steps[i];
        if(!equivalent||!next||step.index!==next.index||!step.evidence||!next.evidence||
           !['PASS','FAIL'].includes(step.outcome)||!['PASS','FAIL'].includes(next.outcome)) return [{id:'step-'+step.index,classification:'notComparable' as const}];
        return regressionRows(step.evidence,next.evidence,true).map(row=>({...row,id:'step-'+step.index+'/'+row.id}));
      });
      if(a.exitCode!==0&&a.exitCode!==1 || b.exitCode!==0&&b.exitCode!==1) rows=[...rows,{id:'scenario-termination',classification:'unknown'}];
    }else{
      const [a,b,prepared]=await Promise.all([importEvidenceFile(root,resolve(root,baseline)),importEvidenceFile(root,resolve(root,current)),prepareCliConfig(root,config)]);
      const ap=cliExecutionPlan(prepared,beforeAt),bp=cliExecutionPlan(prepared,afterAt);
      const equivalent=a.planSha256===ap.sha256 && b.planSha256===bp.sha256 &&
        a.startedAt>=ap.createdAt && a.startedAt<ap.expiresAt && b.startedAt>=bp.createdAt && b.startedAt<bp.expiresAt &&
        a.method===ap.request.method && b.method===bp.request.method && a.contractSha256===ap.request.contractSha256 && b.contractSha256===bp.request.contractSha256;
      rows=regressionRows(a,b,equivalent);
    }
  }catch{return fail(2,'INVALID_COMPARISON_INPUT');}
  if(signal.aborted)return fail(130,'CANCELLED');
  const gate=regressionGate(rows);
  io.stdout(JSON.stringify({...gate,provenance:'user-attested; not authenticated',fixture:'operator-attested; not independently verified'},null,2)+'\n');
  return gate.exitCode;
}
