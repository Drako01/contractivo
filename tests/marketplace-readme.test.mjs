import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { marketplaceReadme, previewPaths } from '../scripts/marketplace-readme.mjs';

const source=readFileSync('README.md','utf8');
test('Marketplace README retains both illustrative previews as absolute HTTPS PNG links',()=>{
  const output=marketplaceReadme(source);
  for(const path of previewPaths){
    const png=readFileSync(path);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),1160);
    assert.equal(png.readUInt32BE(20),860);
    assert.ok(output.includes('https://raw.githubusercontent.com/Drako01/contractivo/main/'+path));
  }
  assert.ok(output.includes('Illustrative design preview, not a runtime screenshot'));
  assert.ok(output.includes('Illustrative light theme preview'));
  assert.ok(!output.includes('.svg)'));
  assert.throws(()=>marketplaceReadme(source.replace('control-center-dark.png','control-center-dark.svg')),/Missing product preview/);
});
