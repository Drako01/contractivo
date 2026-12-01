import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ICON_PATH, validateMarketplaceIcon, verifyMarketplaceIcon } from '../scripts/marketplace-icon.mjs';

const manifest = JSON.parse(readFileSync('packages/extension/package.json','utf8'));
const master = readFileSync('branding/assets/contractivo-icon-256.png');

test('marketplace icon matches official 256px PNG, is separate from launcher',()=>{
  assert.equal(manifest.icon,ICON_PATH);
  assert.equal(manifest.contributes.viewsContainers.activitybar[0].icon,'assets/activity-bar.svg');
  assert.deepEqual(verifyMarketplaceIcon(process.cwd(),manifest),master);
  assert.ok(readFileSync('packages/extension/.vscodeignore','utf8').includes('assets/icon.png'));
});
test('packaging icon gate rejects missing, wrong, malformed and noncanonical images',()=>{
  const small=Buffer.from(master);small.writeUInt32BE(128,16);
  const changed=Buffer.from(master);changed[changed.length-1]^=1;
  for(const [m,png] of [[{...manifest,icon:'assets/icon.png'},master],[manifest,Buffer.alloc(0)],[manifest,small],[manifest,changed]]) {
    assert.throws(()=>validateMarketplaceIcon(m,png,master));
  }
});

// The isolated staging directory is the allowlist; avoid VSCE's files-pattern
// matching on Markdown paths altogether.
test('VSIX staging uses vscodeignore rather than conflicting files patterns',()=>{
  assert.equal(manifest.files,undefined);
  const script=readFileSync('scripts/package-vsix.mjs','utf8');
  assert.ok(script.includes("join(stage,'.vscodeignore')"));
  assert.ok(script.includes("join(stage,'changelog.md')"));
  assert.ok(script.includes("join(stage,'readme.md')"));
});
