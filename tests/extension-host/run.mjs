import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const version = '1.99.0';
const executable = await downloadAndUnzipVSCode(version);
const extension = resolve(process.env.CONTRACTIVO_EXTENSION_PATH ?? 'packages/extension');
const suite = resolve('tests/extension-host/suite.cjs');

function launch(folder, profile, extensions, trusted) {
  const env = { ...process.env, CONTRACTIVO_EXPECT_TRUSTED: String(trusted) };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [
    folder,
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-updates',
    '--disable-extensions',
    '--skip-welcome',
    '--skip-release-notes',
    '--locale=en',
    '--user-data-dir=' + profile,
    '--extensions-dir=' + extensions,
    '--extensionDevelopmentPath=' + extension,
    '--extensionTestsPath=' + suite,
    ...(trusted ? ['--disable-workspace-trust'] : []),
  ];
  return new Promise((done, fail) => {
    const child = spawn(executable, args, { stdio: 'inherit', timeout: 180000, env });
    child.once('error', fail);
    child.once('exit', (code, signal) => {
      if (code === 0) done();
      else fail(new Error('VS Code exited with ' + (code ?? signal)));
    });
  });
}

for (const trusted of [true, false]) {
  const root = await mkdtemp(join(tmpdir(), 'contractivo-host-'));
  try {
    const folder = join(root, 'workspace');
    const profile = join(root, 'profile');
    await mkdir(folder);
    await mkdir(join(profile, 'User'), { recursive: true });
    await writeFile(join(folder, 'openapi.json'), JSON.stringify({ openapi: '3.1.0', paths: {} }));
    await writeFile(join(profile, 'User', 'settings.json'), JSON.stringify({
      'security.workspace.trust.startupPrompt': 'never',
      'security.workspace.trust.banner': 'never',
      'telemetry.telemetryLevel': 'off',
      'update.mode': 'none',
      'workbench.startupEditor': 'none',
    }));
    await launch(folder, profile, join(root, 'extensions'), trusted);
    assert.deepEqual(await readdir(folder), ['openapi.json']);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
}
