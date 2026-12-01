import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export const ICON_PATH = 'assets/contractivo-icon-256.png';
const signature = Buffer.from([137,80,78,71,13,10,26,10]);

/** The icon is the approved raster brand master, never the monochrome launcher. */
export function validateMarketplaceIcon(manifest, png, master) {
  assert.equal(manifest.icon, ICON_PATH, 'Incorrect Marketplace icon path');
  assert.ok(manifest.files?.includes(ICON_PATH), 'Marketplace icon missing from packaging allowlist');
  assert.ok(Buffer.isBuffer(png) && png.length >= 45 && png.subarray(0,8).equals(signature), 'Invalid PNG signature');
  assert.equal(png.readUInt32BE(8), 13, 'Invalid PNG IHDR length');
  assert.equal(png.toString('ascii',12,16), 'IHDR', 'Invalid PNG header');
  assert.equal(png.readUInt32BE(16),256,'Marketplace icon width');
  assert.equal(png.readUInt32BE(20),256,'Marketplace icon height');
  assert.ok(Buffer.isBuffer(master) && png.equals(master), 'Marketplace icon differs from canonical brand asset');
  return png;
}

export function verifyMarketplaceIcon(root, manifest) {
  return validateMarketplaceIcon(manifest,readFileSync(join(root,'packages/extension',ICON_PATH)),readFileSync(join(root,'branding/assets/contractivo-icon-256.png')));
}
