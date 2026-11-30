import type { Labels } from './labels.ts';
import type { EvidenceHistory } from './evidence-history.ts';

/** Only redacted report metadata and fixed action intents enter the central panel. */
export function renderEvidenceSection(labels: Labels, state: ReturnType<EvidenceHistory['view']> | undefined, e: (value: string) => string): string {
  const reports = state?.reports ?? [];
  const latest = reports[0];
  const button = (id: string, label: string) => '<button type="button" class="secondary" id="' + id + '">' + e(label) + '</button> ';
  const classification = {
    introduced: labels.evidenceIntroduced, existing: labels.evidenceExisting, resolved: labels.evidenceResolved,
    stable: labels.evidenceStable, unknown: labels.evidenceUnknown, notComparable: labels.evidenceNotComparable,
  };
  const comparison = state?.comparison;
  return '<section class="panel" aria-labelledby="evidence-title"><h2 id="evidence-title">' + e(labels.evidenceTitle) + '</h2><p>' + e(labels.evidenceHint) + '</p>' + button('evidence-import', labels.evidenceImport) +
    (!latest ? '<p role="status">' + e(labels.evidenceEmpty) + '</p></section>' :
      '<dl><div><dt>' + e(labels.evidenceRuns) + '</dt><dd>' + reports.length + '</dd></div><div><dt>' + e(labels.evidenceLatest) +
      '</dt><dd>' + e(latest.method + ' · ' + latest.verdict) + '</dd></div><div><dt>' + e(labels.evidenceBaseline) +
      '</dt><dd>' + e(state?.baselineId ?? labels.none) + '</dd></div></dl><p>' + e(labels.evidenceRecent) + '</p><ul class="entries">' +
      reports.slice(0, 10).map((report) => '<li><strong>' + e(report.method + ' · ' + report.verdict + ' · ' + (state?.importedIds?.includes(report.runId) ? labels.evidenceImportedSource : labels.evidenceLocalSource)) + '</strong> · ' + e(new Date(report.finishedAt).toISOString()) +
      '<br><code>' + e(report.runId) + '</code><br>' + e(Object.entries(report.counts).map(([key, value]) => key + ' ' + value).join(' · ')) + '</li>').join('') +
      '</ul>' + button('evidence-export', labels.evidenceExport) + button('evidence-baseline', labels.evidenceBaseline) +
      (state?.baselineId ? button('evidence-clear-baseline', labels.evidenceClearBaseline) : '') +
      (state?.baselineId && state.baselineId !== latest.runId ? button('evidence-compare', labels.evidenceCompare) : '') +
      button('evidence-clear', labels.evidenceClear) +
      (comparison ? '<h3>' + e(labels.evidenceCompare) + '</h3><p role="status">' + e(comparison.compatible ? labels.evidenceCompared : labels.evidenceNotComparable) +
      '</p><ul class="entries">' + comparison.rows.map((row) => '<li><code>' + e(row.id) + '</code> · ' + e(classification[row.classification]) + '</li>').join('') + '</ul>' : '') +
      '</section>');
}
