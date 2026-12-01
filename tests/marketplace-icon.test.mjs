import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ICON_PATH, validateMarketplaceIcon, verifyMarketplaceIcon } from '../scripts/marketplace-icon.mjs';

const manifest = JSON.parse(readFileSync('packages/extension/package.json','utf8'));
const master = readFileSync('branding/assets/contractivo-icon-256.png');

test('marketplace icon matches official 256px PNG, is allowlisted and separate from launcher',()=>{
  assert.equal(manifest.icon,ICON_PATH);
  assert.equal(manifest.contributes.viewsContainers.activitybar[0].icon,'assets/activity-bar.svg');
  assert.deepEqual(verifyMarketplaceIcon(process.cwd(),manifest),master);
  assert.ok(!manifest.files.includes('assets/icon.png'));
});
test('packaging icon gate rejects missing, wrong, malformed and noncanonical images',()=>{
  const small=Buffer.from(master);small.writeUInt32BE(128,16);
  const changed=Buffer.from(master);changed[changed.length-1]^=1;
  for(const [m,png] of [[{...manifest,icon:'assets/icon.png'},master],[{...manifest,files:[]},master],[manifest,Buffer.alloc(0)],[manifest,small],[manifest,changed]]) {
    assert.throws(()=>validateMarketplaceIcon(m,png,master));
  }
});

// VSCE automatically includes readme.md; changelog.md needs its normalized lowercase include.
test('VSCE special documentation files are not duplicated in the explicit include patterns',()=>{
  assert.ok(!manifest.files.some(pattern=>pattern.toLowerCase()==='readme.md'));
  assert.ok(!manifest.files.includes('CHANGELOG.md'));
  assert.ok(manifest.files.includes('changelog.md'));
});
