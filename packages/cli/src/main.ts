import { runCli } from './commands.ts';

const controller=new AbortController();
const cancel=() => controller.abort();
process.once('SIGINT',cancel);
process.once('SIGTERM',cancel);
try {
  process.exitCode=await runCli(process.argv.slice(2),process.cwd(),{
    stdout:(text)=>{ process.stdout.write(text); },stderr:(text)=>{ process.stderr.write(text); },
  },controller.signal);
} catch {
  process.stderr.write('Contractivo: OPERATIONAL_ERROR\n');
  process.exitCode=3;
} finally {
  process.removeListener('SIGINT',cancel);
  process.removeListener('SIGTERM',cancel);
}
