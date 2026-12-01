import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { importEvidenceFile } from '../../adapters/src/evidence-validation.ts';
import { evidenceFormats, recordRun, renderEvidence } from '../../adapters/src/run-evidence.ts';
import { executeDeclaredAssertions } from '../../adapters/src/http-assertions.ts';
import { isCurrentPlan } from '../../adapters/src/execution-plan.ts';
import { strictEvidenceGate } from '../../core/src/evidence-gate.ts';
import { importScenarioEvidence, renderScenarioEvidence } from '../../adapters/src/scenario-evidence.ts';
import { importAnyEvidence,isAdvancedKind,renderAdvancedEvidence,vinculivoEnvelope } from '../../adapters/src/advanced-evidence.ts';
import { profileCommand } from '../../application/src/environment-profiles.ts';
import { generateNegative } from '../../application/src/generate-negative.ts';
import { importCollection } from '../../application/src/import-collection.ts';
import { consumerCompatibility } from '../../application/src/consumer-compatibility.ts';
import { paginationCommand } from '../../application/src/pagination.ts';
import { matrixCommand } from '../../application/src/authorization-matrix.ts';
import { catalogCommand } from '../../application/src/catalog.ts';
import { fixtureCommand } from '../../application/src/fixture-lifecycle.ts';
import { generateCases } from '../../application/src/generate-cases.ts';
import { compareCommand } from './compare.ts';
import { runScenarioCommand } from './scenario.ts';
import { cliExecutionPlan, planReceipt, prepareCliConfig, workspaceRelative } from './config.ts';

export type CliIO = Readonly<{ stdout: (text: string) => void; stderr: (text: string) => void }>;
type Command = 'validate' | 'plan' | 'run' | 'report' | 'gate' | 'scenario-plan' | 'scenario-run' | 'scenario-report' | 'scenario-gate' | 'compare' | 'scenario-compare' | 'generate' | 'fixture-plan' | 'fixture-run' | 'catalog-init' | 'catalog-list' | 'catalog-get' | 'catalog-add' | 'catalog-edit' | 'catalog-duplicate' | 'catalog-delete' | 'catalog-add-report' | 'catalog-baseline' | 'catalog-prune' | 'matrix-plan' | 'matrix-run' | 'pagination-plan' | 'pagination-run' | 'collection-import' | 'consumer-check' | 'consumer-plan' | 'consumer-run' | 'consumer-compare' | 'generate-negative' | 'profile-init' | 'profile-list' | 'profile-put' | 'profile-delete' | 'advanced-report' | 'advanced-gate' | 'vinculivo-export';
const usage = [
  'Contractivo CLI — single-request local REST verification',
  'validate --config <relative.json>',
  'plan --config <relative.json>',
  'run --config <relative.json> --created-at <milliseconds> --approve <planSha256> --allow-network --json',
  'scenario-plan --config <relative.json> [--tag <tag>] [--step <id>] [--operation "GET /path"]',
  'scenario-run --config <relative.json> [--tag <tag>] [--step <id>] [--operation "GET /path"] --created-at <milliseconds> --approve <planSha256> --allow-network --json',
  'advanced-report --input <relative.json> --format <json|markdown|junit>; advanced-gate --input <relative.json> --trust-report',
  'vinculivo-export --input <relative.json> --trust-report',
  'profile-init --write; profile-list; profile-put --id <alias> --base-url <loopback> --expect <sha256> --write; profile-delete --id <alias> --expect <sha256> --write',
  'collection-import --input <relative> --format <postman|bruno> --contract <relative> --base-url <loopback>',
  'consumer-check --input <relative.json> --contract <provider>',
  'consumer-plan --config <scenario.json>; consumer-run --config <scenario.json> --created-at <ms> --approve <hash> --allow-network --json; both accept scenario selectors',
  'pagination-plan --config <relative.json>',
  'pagination-run --config <relative.json> --created-at <ms> --approve <hash> --allow-network --json',
  'matrix-plan --config <relative.json> [--role <alias>] [--tenant <alias>] [--identity <alias>]',
  'matrix-run --config <relative.json> [--role <alias>] [--tenant <alias>] [--identity <alias>] --created-at <ms> --approve <hash> --allow-network --allow-identities --json',
  'catalog-init --catalog <name> --write; catalog-list --catalog <name> [--query <id>] [--tag <tag>]',
  'catalog-get --catalog <name> --id <id>; catalog-add/edit/delete/duplicate/add-report/baseline/prune require --expect <sha256> --write',
  'fixture-plan --config <relative.json>',
  'fixture-run --config <relative.json> --created-at <ms> --approve <hash> --allow-network --allow-mutation --confirm-cleanup [--confirm-replay|--confirm-transition] --json',
  'generate-negative --config <valid mutation.json> --seed <integer> --limit <1-8>',
  'generate --contract <relative.json|yaml> --base-url <loopback> --seed <integer> --limit <1-8>',
  'scenario-report --input <relative.json> --format <json|markdown|junit>',
  'scenario-gate --input <relative.json> --trust-report',
  'compare --baseline <relative.json> --current <relative.json> --config <relative.json> --baseline-created-at <ms> --current-created-at <ms> --trust-report --equivalent-fixture',
  'scenario-compare and consumer-compare accept the same flags and optional --tag, --step, --operation',
  'report --input <relative.json> --format <json|markdown|junit>',
  'gate --input <relative.json> --trust-report',
  'Run only against an authorized disposable loopback API. GET/HEAD only; synthetic inputs, no credentials.',
  'Plan is offline and redacted. Inspect config/contract before approving. Each invocation requires explicit approval.',
  'Strict and regression-only gates require explicit trust. Imported digest does not authenticate provenance.',
].join('\n')+'\n';
const options: Record<Command, readonly string[]> = {
  validate:['config'],plan:['config'],run:['config','created-at','approve','allow-network','json'],
  report:['input','format'],gate:['input','trust-report'],
  'advanced-report':['input','format'],'advanced-gate':['input','trust-report'],'vinculivo-export':['input','trust-report'],
  'profile-init':['write'],'profile-list':[],'profile-put':['id','base-url','expect','write'],'profile-delete':['id','expect','write'],
  'collection-import':['input','format','contract','base-url'],'consumer-check':['input','contract'],
  'consumer-plan':['config','tag','step','operation'],'consumer-run':['config','tag','step','operation','created-at','approve','allow-network','json'],
  'pagination-plan':['config'],'pagination-run':['config','created-at','approve','allow-network','json'],
  'matrix-plan':['config','role','tenant','identity'], 'matrix-run':['config','role','tenant','identity','created-at','approve','allow-network','allow-identities','json'],
  'catalog-init':['catalog','write'], 'catalog-list':['catalog','query','tag'], 'catalog-get':['catalog','id'],
  'catalog-add':['catalog','id','input','expect','write'], 'catalog-edit':['catalog','id','input','expect','write'],
  'catalog-duplicate':['catalog','id','new-id','expect','write'], 'catalog-delete':['catalog','id','expect','write'],
  'catalog-add-report':['catalog','input','expect','write'], 'catalog-baseline':['catalog','id','expect','write'], 'catalog-prune':['catalog','expect','write'],
  'fixture-plan':['config'], 'fixture-run':['config','created-at','approve','allow-network','allow-mutation','confirm-cleanup','confirm-replay','confirm-transition','json'],
  'generate-negative':['config','seed','limit'],
  generate:['contract','base-url','seed','limit'],
  'scenario-report':['input','format'], 'scenario-gate':['input','trust-report'],
  compare:['baseline','current','config','baseline-created-at','current-created-at','trust-report','equivalent-fixture'],
  'scenario-compare':['baseline','current','config','baseline-created-at','current-created-at','trust-report','equivalent-fixture','tag','step','operation'],
  'consumer-compare':['baseline','current','config','baseline-created-at','current-created-at','trust-report','equivalent-fixture','tag','step','operation'],
  'scenario-plan':['config','tag','step','operation'], 'scenario-run':['config','tag','step','operation','created-at','approve','allow-network','json'],
};
const flags = new Set(['allow-network','json','trust-report','equivalent-fixture','allow-mutation','confirm-cleanup','confirm-replay','confirm-transition','write','allow-identities']);
function parseArgs(args: readonly string[]): {command:Command;values:Map<string,string>} | undefined {
  const command = args[0] as Command;
  if (!Object.hasOwn(options,command)) return undefined;
  const values = new Map<string,string>();
  for (let i=1;i<args.length;i++) {
    const token = args[i];
    if (!token.startsWith('--')) return undefined;
    const name = token.slice(2);
    if (!options[command].includes(name) || values.has(name)) return undefined;
    if (flags.has(name)) values.set(name,'true');
    else {
      const value = args[++i];
      if (!value || value.startsWith('--') || value.length > 1024) return undefined;
      values.set(name,value);
    }
  }
  return {command,values};
}

export async function runCli(args: readonly string[], root: string, io: CliIO, signal: AbortSignal = new AbortController().signal, now: () => number = Date.now): Promise<number> {
  const fail = (code: number, reason: string): number => { io.stderr('Contractivo: '+reason+'\n'); return code; };
  if (args.length === 1 && (args[0] === '--help' || args[0] === 'help')) { io.stdout(usage); return 0; }
  const parsed = parseArgs(args);
  if (!parsed) return fail(2,'INVALID_ARGUMENTS; use --help');
  const {command,values} = parsed;
  if (signal.aborted) return fail(130,'CANCELLED');
  if (command === 'scenario-plan' || command === 'scenario-run'||command==='consumer-plan'||command==='consumer-run') {
    if ((command === 'scenario-run'||command==='consumer-run') && !values.has('json')) return fail(2,'MISSING_ARGUMENT');
    return runScenarioCommand(command,values,root,io,signal,now);
  }
  if(command==='advanced-report'||command==='advanced-gate'||command==='vinculivo-export'){
    const input=values.get('input'),format=evidenceFormats.find(v=>v===values.get('format'));
    if(!workspaceRelative(input)||command==='advanced-report'&&!format)return fail(2,'INVALID_EVIDENCE_PATH_OR_FORMAT');
    if(command!=='advanced-report'&&!values.has('trust-report'))return fail(4,'EXPLICIT_REPORT_TRUST_REQUIRED');
    try{
      const report=await importAnyEvidence(root,resolve(root,input));if(signal.aborted)return fail(130,'CANCELLED');
      if(command==='vinculivo-export'){io.stdout(JSON.stringify(vinculivoEnvelope(report),null,2)+'\n');return 0;}
      if(report.kind==='single-request'||report.kind==='scenario-run')return fail(2,'INVALID_ADVANCED_EVIDENCE');
      if(command==='advanced-report'&&format){io.stdout(renderAdvancedEvidence(report,format));return 0;}
      io.stdout(JSON.stringify({gate:'strict',exitCode:report.exitCode,digest:report.digest,provenance:'user-attested; not authenticated'})+'\n');return report.exitCode;
    }catch{return fail(2,'INVALID_EVIDENCE');}
  }
  if(command.startsWith('profile-'))return profileCommand(command,values,root,io,signal);
  if(command==='collection-import'||command==='consumer-check'){
    const input=values.get('input'),contract=values.get('contract'),format=values.get('format'),baseUrl=values.get('base-url');
    if(!workspaceRelative(input)||!workspaceRelative(contract))return fail(2,'INVALID_IMPORT_PATH');
    try{
      if(command==='collection-import'){
        if(!format||!baseUrl)return fail(2,'MISSING_ARGUMENT');
        const report=await importCollection(root,input,format,contract,baseUrl);if(signal.aborted)return fail(130,'CANCELLED');io.stdout(JSON.stringify(report,null,2)+'\n');return 0;
      }
      const report=await consumerCompatibility(root,input,contract);if(signal.aborted)return fail(130,'CANCELLED');io.stdout(JSON.stringify(report,null,2)+'\n');return report.exitCode;
    }catch{return fail(2,'INVALID_IMPORT_OR_CONSUMER');}
  }
  if(command==='pagination-plan'||command==='pagination-run')return paginationCommand(command,values,root,io,signal,now);
  if(command==='matrix-plan'||command==='matrix-run')return matrixCommand(command,values,root,io,signal,now,alias=>process.env['CONTRACTIVO_TEST_TOKEN_'+alias.toUpperCase().replaceAll('-','_')]);
  if(command.startsWith('catalog-'))return catalogCommand(command,values,root,io,signal,now);
  if(command==='fixture-plan'||command==='fixture-run')return fixtureCommand(command,values,root,io,signal,now);
  if(command==='generate-negative'){
    const path=values.get('config'),seed=values.get('seed'),limit=values.get('limit');
    if(!workspaceRelative(path)||!seed||!limit||!(/^(?:0|[1-9]\d*)$/u.test(seed))||!(/^[1-8]$/u.test(limit)))return fail(2,'INVALID_GENERATION_ARGUMENTS');
    try{const report=await generateNegative(root,path,Number(seed),Number(limit));if(signal.aborted)return fail(130,'CANCELLED');io.stdout(JSON.stringify(report,null,2)+'\n');return 0;}catch{return fail(2,'INVALID_NEGATIVE_GENERATION');}
  }
  if(command==='generate'){
    const contract=values.get('contract'),baseUrl=values.get('base-url'),seed=values.get('seed'),limit=values.get('limit');
    if(!workspaceRelative(contract)||!baseUrl||!seed||!limit||!/^(?:0|[1-9]\d*)$/u.test(seed)||!/^[1-8]$/u.test(limit))return fail(2,'INVALID_GENERATION_ARGUMENTS');
    try{
      const output=await generateCases(root,contract,baseUrl,Number(seed),Number(limit));
      if(signal.aborted)return fail(130,'CANCELLED');
      io.stdout(JSON.stringify(output,null,2)+'\n');return 0;
    }catch{return fail(2,'INVALID_GENERATION_INPUT');}
  }
  if (command === 'compare' || command === 'scenario-compare' || command === 'consumer-compare') return compareCommand(command,values,root,io,signal);
  if (command === 'scenario-report' || command === 'scenario-gate') {
    if(command==='scenario-gate'&&!values.has('trust-report')) return fail(4,'EXPLICIT_REPORT_TRUST_REQUIRED');
    const input=values.get('input'),format=evidenceFormats.find(value=>value===values.get('format'));
    if(!workspaceRelative(input)||command==='scenario-report'&&!format) return fail(2,'INVALID_EVIDENCE_PATH_OR_FORMAT');
    try{
      const report=await importScenarioEvidence(root,resolve(root,input));
      if(signal.aborted)return fail(130,'CANCELLED');
      if(command==='scenario-report'&&format){io.stdout(renderScenarioEvidence(report,format));return 0;}
      io.stdout(JSON.stringify({gate:'strict',exitCode:report.exitCode,digest:report.digest,provenance:'user-attested; not authenticated'})+'\n');
      return report.exitCode;
    }catch{return fail(2,'INVALID_EVIDENCE');}
  }
  if (command === 'run' && (!values.has('allow-network') || !values.has('approve') || !values.has('created-at'))) return fail(4,'EXPLICIT_PLAN_APPROVAL_REQUIRED');
  if (command === 'gate' && !values.has('trust-report')) return fail(4,'EXPLICIT_REPORT_TRUST_REQUIRED');
  if (options[command].some((name) => !values.has(name))) return fail(2,'MISSING_ARGUMENT');
  if (command === 'report' || command === 'gate') {
    const input=values.get('input');
    if (!workspaceRelative(input) || !input.endsWith('.json')) return fail(2,'INVALID_EVIDENCE_PATH');
    const format=evidenceFormats.find((value) => value === values.get('format'));
    if (command === 'report' && !format) return fail(2,'INVALID_REPORT_FORMAT');
    try {
      const report=await importEvidenceFile(root,resolve(root,input));
      if (signal.aborted) return fail(130,'CANCELLED');
      if (command === 'report' && format) { io.stdout(renderEvidence(report,format)); return 0; }
      const gate=strictEvidenceGate(report);
      io.stdout(JSON.stringify({...gate,runId:report.runId,digest:report.digest,provenance:'user-attested; not authenticated'})+'\n');
      return gate.exitCode;
    } catch { return fail(2,'INVALID_EVIDENCE'); }
  }
  const configPath=values.get('config');
  if (!workspaceRelative(configPath)) return fail(2,'INVALID_CONFIG_PATH');
  try {
    const prepared=await prepareCliConfig(root,configPath);
    if (signal.aborted) return fail(130,'CANCELLED');
    if (command === 'validate') {
      cliExecutionPlan(prepared,now());
      io.stdout(JSON.stringify({valid:true,contractSha256:prepared.inventory.source.sha256,configSha256:prepared.configSha256,method:prepared.preview.method})+'\n');
      return 0;
    }
    if (command === 'plan') {
      const plan=cliExecutionPlan(prepared,now());
      io.stdout(JSON.stringify(planReceipt(prepared,plan),null,2)+'\n');
      return 0;
    }
    const raw=values.get('created-at') ?? '', approval=values.get('approve') ?? '';
    if (!/^(?:0|[1-9]\d{0,15})$/u.test(raw) || !/^[a-f0-9]{64}$/u.test(approval)) return fail(4,'INVALID_APPROVAL');
    const createdAt=Number(raw);
    const plan=cliExecutionPlan(prepared,createdAt);
    if (plan.sha256 !== approval || !isCurrentPlan(plan,prepared.projectId,prepared.inventory,prepared.environment,prepared.preview,now())) return fail(4,'STALE_OR_ALTERED_APPROVAL');
    // Re-read both sources before any IO; exact config bytes are part of projectId and plan hash.
    const fresh=await prepareCliConfig(root,configPath);
    if (signal.aborted) return fail(130,'CANCELLED');
    if (!isCurrentPlan(plan,fresh.projectId,fresh.inventory,fresh.environment,fresh.preview,now())) return fail(4,'STALE_OR_ALTERED_APPROVAL');
    const started=now();
    const result=await executeDeclaredAssertions(fresh.inventory,plan,signal);
    const report=recordRun(plan,result,started,Math.max(started,now()),randomBytes(32)).report;
    io.stdout(renderEvidence(report,'json'));
    return strictEvidenceGate(report).exitCode;
  } catch { return fail(2,'INVALID_CONFIG_OR_PLAN'); }
}
