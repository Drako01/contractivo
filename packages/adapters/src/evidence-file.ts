import { randomBytes } from 'node:crypto';
import { lstat, open, realpath, link, unlink } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import type { RunEvidence } from '../../core/src/run-evidence.ts';
import { evidenceFilename, renderEvidence } from './run-evidence.ts';
import type { EvidenceFormat } from './run-evidence.ts';

/** Generated filename in the explicitly selected local root, no overwrite or non-atomic fallback. */
export async function exportEvidenceFile(rootPath: string, report: RunEvidence, format: EvidenceFormat, current: () => boolean = () => true): Promise<string> {
  if (!isAbsolute(rootPath) || !current()) throw new Error('UNSAFE_EXPORT_ROOT');
  const root = resolve(rootPath);
  const initial = await lstat(root);
  if (!initial.isDirectory() || initial.isSymbolicLink()) throw new Error('UNSAFE_EXPORT_ROOT');
  const canonical = await realpath(root);
  const sameRoot = async (): Promise<boolean> => {
    const now = await lstat(root);
    return current() && now.isDirectory() && !now.isSymbolicLink() && now.dev === initial.dev &&
      now.ino === initial.ino && await realpath(root) === canonical;
  };
  const destination = join(canonical, evidenceFilename(report, format));
  const content = renderEvidence(report, format);
  if (Buffer.byteLength(content, 'utf8') > 32768 || !await sameRoot()) throw new Error('UNSAFE_EXPORT_ROOT');
  const temporary = join(canonical, '.contractivo-' + randomBytes(16).toString('hex') + '.tmp');
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try { await handle.writeFile(content, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    if (!await sameRoot() || !current()) throw new Error('UNSAFE_EXPORT_ROOT');
    await link(temporary, destination);
    return destination;
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
