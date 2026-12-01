import { randomBytes } from 'node:crypto';
import { lstat, open, realpath, link, unlink } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import { evidenceFilename, renderEvidence } from './run-evidence.ts';
import type { EvidenceFormat } from './run-evidence.ts';
import { renderAdvancedEvidence,vinculivoEnvelope,ADVANCED_LIMIT } from './advanced-evidence.ts';
import type { AdvancedEvidence,AnyEvidence } from './advanced-evidence.ts';
import { renderScenarioEvidence, SCENARIO_EVIDENCE_LIMIT } from './scenario-evidence.ts';
import type { ScenarioEvidence } from './scenario-evidence.ts';

/** Generated filename in the explicitly selected local root, no overwrite or non-atomic fallback. */
export async function exportEvidenceFile(rootPath: string, report: RunEvidence, format: EvidenceFormat, current: () => boolean = () => true): Promise<string> {
  return writeNewEvidence(rootPath,evidenceFilename(report,format),renderEvidence(report,format),32768,current);
}
export async function exportScenarioEvidenceFile(rootPath:string, report:ScenarioEvidence, format:EvidenceFormat, current:()=>boolean=()=>true):Promise<string>{
  const content=renderScenarioEvidence(report,format);
  return writeNewEvidence(rootPath,'contractivo-scenario-'+report.runId+'.'+({json:'json',markdown:'md',junit:'xml'} as const)[format],content,SCENARIO_EVIDENCE_LIMIT,current);
}
export async function exportAdvancedEvidenceFile(rootPath:string,report:AdvancedEvidence,format:EvidenceFormat,current:()=>boolean=()=>true):Promise<string>{
  return writeNewEvidence(rootPath,'contractivo-advanced-'+report.runId+'.'+({json:'json',markdown:'md',junit:'xml'} as const)[format],renderAdvancedEvidence(report,format),ADVANCED_LIMIT,current);
}
export async function exportVinculivoFile(rootPath:string,report:AnyEvidence,current:()=>boolean=()=>true):Promise<string>{
  return writeNewEvidence(rootPath,'contractivo-vinculivo-'+report.runId+'.json',JSON.stringify(vinculivoEnvelope(report),null,2)+'\n',8192,current);
}
async function writeNewEvidence(rootPath:string,filename:string,content:string,maxBytes:number,current:()=>boolean):Promise<string>{
  if (!/^(?:contractivo-run|contractivo-scenario|contractivo-advanced|contractivo-vinculivo)-[a-f0-9]{32}\.(?:json|md|xml)$/u.test(filename)) throw new Error('UNSAFE_EXPORT_NAME');
  if (!isAbsolute(rootPath) || !current()) throw new Error('UNSAFE_EXPORT_ROOT');
  const root = resolve(rootPath);
  const initial = await lstat(root);
  if (!initial.isDirectory() || initial.isSymbolicLink()) throw new Error('UNSAFE_EXPORT_ROOT');
  const canonical = await realpath(root);
  const sameRoot = async (): Promise<boolean> => {
    const now = await lstat(root);
    return current() && now.isDirectory() && !now.isSymbolicLink() && now.dev === initial.dev &&
      now.ino === initial.ino && await realpath(root) === canonical;
  };
  const destination = join(canonical, filename);
  if (Buffer.byteLength(content, 'utf8') > maxBytes || !await sameRoot()) throw new Error('UNSAFE_EXPORT_ROOT');
  const temporary = join(canonical, '.contractivo-' + randomBytes(16).toString('hex') + '.tmp');
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try { await handle.writeFile(content, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    if (!await sameRoot() || !current()) throw new Error('UNSAFE_EXPORT_ROOT');
    await link(temporary, destination);
    return destination;
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
