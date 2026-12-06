import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

await build({
  entryPoints: ['packages/extension/src/extension.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode'],
  outfile: 'packages/extension/dist/extension.cjs',
});

await build({
  entryPoints: ['packages/cli/src/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'packages/cli/dist/contractivo.mjs',
});

// MCP server for Lola (ArmotuSitio IDE) and any MCP client, plus the static tool manifest the IDE reads.
const { version } = JSON.parse(readFileSync('packages/extension/package.json', 'utf8'));
await build({
  entryPoints: ['packages/extension/src/mcp.ts'],
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'external',
  define: { __CONTRACTIVO_VERSION__: JSON.stringify(version) },
  // Bundled CommonJS dependencies still call require().
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  outfile: 'packages/extension/dist/mcp.mjs',
});
execFileSync(process.execPath, [
  'node_modules/@armotusitio/mcp-kit/dist/manifest-cli.js', 'packages/extension/dist/mcp.mjs', 'packages/extension/dist/mcp-tools.json',
], { stdio: 'inherit' });
