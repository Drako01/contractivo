import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createServer } from '../packages/extension/src/mcp-server.ts';

const [tool] = createServer('0.0.0-test').tools;

async function project(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'contractivo-mcp-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'api'));
  await copyFile('fixtures/shop/openapi.yaml', join(root, 'api/shop.yaml'));
  await writeFile(join(root, 'api/broken.json'), '{"openapi":');
  await writeFile(join(root, 'api/notes.txt'), 'not a contract');
  return root;
}
const context = (root) => ({
  root,
  locale: 'en',
  signal: new AbortController().signal,
  progress: async () => {},
  resolvePath: async (relative) => {
    if (relative.startsWith('..'))
      throw Object.assign(new Error('outside'), { code: 'EXT_KIT_PATH_OUTSIDE_PROJECT' });
    return join(root, relative);
  },
});

test('the MCP tool only reads and the extension declares the server for the ArmotuSitio IDE', async () => {
  assert.deepEqual(
    [tool.name, tool.annotations],
    [
      'contractivo_analyze_contract',
      { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    ],
  );
  const { default: pkg } = await import('../packages/extension/package.json', {
    with: { type: 'json' },
  });
  assert.deepEqual(pkg.armotusitio.mcp, {
    protocol: 1,
    command: 'node',
    args: ['dist/mcp.mjs', 'mcp'],
    tools: 'dist/mcp-tools.json',
  });
});

test('analyze_contract inventories a project contract offline', async (t) => {
  const root = await project(t);
  const result = await tool.run({ contract: 'api/shop.yaml' }, context(root));
  assert.equal(result.data.contract, 'api/shop.yaml');
  assert.ok(result.data.operationCount > 0);
  assert.equal(result.data.operations.length, result.data.operationCount);
  assert.ok(
    result.data.operations.every(
      (operation) => operation.path.startsWith('/') && Array.isArray(operation.parameters),
    ),
  );
  assert.match(result.summary, /no request was sent/);
});

test('analyze_contract reports unreadable contracts with stable codes and refuses paths outside the project', async (t) => {
  const root = await project(t);
  await assert.rejects(tool.run({ contract: 'api/broken.json' }, context(root)), {
    code: 'EXT_CONTRACTIVO_INVALID_JSON',
  });
  await assert.rejects(tool.run({ contract: 'api/notes.txt' }, context(root)), {
    code: 'EXT_CONTRACTIVO_UNSUPPORTED_FORMAT',
  });
  await assert.rejects(tool.run({ contract: '../outside.yaml' }, context(root)), {
    code: 'EXT_KIT_PATH_OUTSIDE_PROJECT',
  });
});
