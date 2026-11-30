import type { RunEvidence, ComparisonClass } from './run-evidence.ts';
export type RegressionRow = Readonly<{ id: string; classification: ComparisonClass | 'notApplicable' }>;
export type RegressionResult = Readonly<{ gate: 'regression-only'; exitCode: 0 | 1 | 3; rows: readonly RegressionRow[]; reason: string }>;
/** Only callers with exact independently rebuilt plans and explicit fixture attestation may pass comparable=true. */
export function regressionRows(baseline: RunEvidence, current: RunEvidence, comparable: boolean): readonly RegressionRow[] {
  const compatible = comparable && baseline.runId!==current.runId && baseline.executionStatus==='completed' &&
    current.executionStatus==='completed' && baseline.method===current.method && ['GET','HEAD'].includes(current.method) &&
    baseline.contractSha256===current.contractSha256;
  const before=new Map(baseline.results.map(row=>[row.id,row]));
  const after=new Map(current.results.map(row=>[row.id,row]));
  return Object.freeze([...new Set([...before.keys(),...after.keys()])].sort().map(id=>{
    const a=before.get(id),b=after.get(id);
    let classification: RegressionRow['classification']='unknown';
    if(!compatible) classification='notComparable';
    else if(a?.verdict==='PASS' && b?.verdict==='PASS') classification='stable';
    else if(a?.verdict==='PASS' && b?.verdict==='FAIL') classification='introduced';
    else if(a?.verdict==='FAIL' && b?.verdict==='FAIL') classification='existing';
    else if(a?.verdict==='FAIL' && b?.verdict==='PASS') classification='resolved';
    else if(a?.verdict==='SKIP' && a.reason==='noExpectation' && b?.verdict==='SKIP' && b.reason==='noExpectation') classification='notApplicable';
    return Object.freeze({id,classification});
  }));
}
export function regressionGate(rows: readonly RegressionRow[]): RegressionResult {
  const incomplete = !rows.length || rows.some(row=>row.classification==='unknown'||row.classification==='notComparable') ||
    rows.every(row=>row.classification==='notApplicable');
  const introduced = rows.some(row=>row.classification==='introduced');
  return Object.freeze({gate:'regression-only',exitCode:incomplete?3:introduced?1:0,rows,
    reason:incomplete?'incompleteOrIncomparable':introduced?'introducedFailure':'noIntroducedFailure'});
}
