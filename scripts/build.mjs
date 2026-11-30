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
