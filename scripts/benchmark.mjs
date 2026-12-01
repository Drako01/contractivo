import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { cpus, totalmem, release } from 'node:os';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';

const paths = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [
  '/items/' + i, { get: { responses: { 200: { description: 'ok' } } } },
]));
const input = JSON.stringify({ openapi: '3.1.0', info: { title: 'Synthetic benchmark', version: '1' }, paths });
const baselineRss = process.memoryUsage().rss;
let peakSampledRss = baselineRss;
const samples = [];
for (let i = 0; i < 22; i++) {
  const start = performance.now();
  const inventory = importOpenApiJson(input, 'benchmark.json');
  assert.equal(inventory.operations.length, 500);
  const elapsed = performance.now() - start;
  peakSampledRss = Math.max(peakSampledRss, process.memoryUsage().rss);
  if (i >= 2) samples.push(elapsed);
}
samples.sort((a, b) => a - b);
const percentile = (p) => samples[Math.ceil(samples.length * p) - 1];
const rssIncreaseBytes = peakSampledRss - baselineRss;
const result = {
  fixture: 'synthetic-500-operations',
  inputBytes: Buffer.byteLength(input),
  node: process.version,
  platform: process.platform,
  osRelease: release(),
  arch: process.arch,
  cpu: cpus()[0]?.model ?? 'unknown',
  logicalCpus: cpus().length,
  totalMemoryBytes: totalmem(),
  warmupIterations: 2,
  iterations: samples.length,
  minMs: samples[0],
  medianMs: (samples[9] + samples[10]) / 2,
  p95Ms: percentile(0.95),
  maxMs: samples.at(-1),
  baselineRssBytes: baselineRss,
  peakSampledRssBytes: peakSampledRss,
  rssIncreaseBytes,
  targets: { maxMs: 3000, sampledRssIncreaseBytes: 150 * 1024 * 1024 },
  withinSampledTargets: samples.at(-1) <= 3000 && rssIncreaseBytes <= 150 * 1024 * 1024,
  limitations: 'Parser inventory only; sampled process RSS is not a continuous peak or whole-product certification.',
};
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes('--strict') && !result.withinSampledTargets) process.exitCode = 1;
