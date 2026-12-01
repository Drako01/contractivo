import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
const paths=Object.fromEntries(Array.from({length:500},(_,i)=>['/items/'+i,{get:{responses:{200:{description:'ok'}}}}]));
const input=JSON.stringify({openapi:'3.1.0',info:{title:'Synthetic benchmark',version:'1'},paths});
const samples=[];
for(let i=0;i<12;i++){
  const start=performance.now(),inventory=importOpenApiJson(input,'benchmark.json');
  assert.equal(inventory.operations.length,500);
  if(i>=2)samples.push(performance.now()-start);
}
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({fixture:'synthetic-500-operations',node:process.version,platform:process.platform,arch:process.arch,iterations:samples.length,minMs:samples[0],medianMs:samples[4],p95Ms:samples[9],rssBytes:process.memoryUsage().rss,limitations:'Parser inventory only; not a release threshold or production latency claim'},null,2));
