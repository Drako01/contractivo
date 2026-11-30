import { build } from 'esbuild';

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
