import { constants } from 'node:fs';
import type { Stats } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

function sameFile(a: Stats, b: Stats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

function inside(root: string, candidate: string): string {
  const path = relative(root, candidate);
  if (!path || path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) {
    throw new Error('OUTSIDE_WORKSPACE');
  }
  return path;
}

/** Only an explicitly chosen, bounded, regular UTF-8 file inside one local root. */
export async function readWorkspaceText(rootPath: string, filePath: string, maxBytes: number): Promise<Readonly<{ text: string; source: string }>> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1_048_576) throw new Error('DOCUMENT_LIMIT');
  if (!isAbsolute(rootPath) || !isAbsolute(filePath)) throw new Error('INVALID_SOURCE');
  const root = resolve(rootPath);
  const requested = resolve(filePath);
  const local = inside(root, requested);
  const rootStat = await lstat(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error('UNSAFE_SOURCE');
  const canonicalRoot = await realpath(root);
  let cursor = canonicalRoot;
  for (const part of local.split(sep)) {
    cursor = join(cursor, part);
    const stat = await lstat(cursor);
    if (stat.isSymbolicLink()) throw new Error('UNSAFE_SOURCE');
  }
  const target = await realpath(cursor);
  inside(canonicalRoot, target);
  const before = await lstat(target);
  if (!before.isFile()) throw new Error('UNSAFE_SOURCE');
  if (before.size > maxBytes) throw new Error('DOCUMENT_LIMIT');

  const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || !sameFile(before, opened) || await realpath(cursor) !== target) {
      throw new Error('SOURCE_CHANGED');
    }
    const buffer = Buffer.alloc(maxBytes + 1);
    let count = 0;
    while (count < buffer.length) {
      const result = await handle.read(buffer, count, buffer.length - count, count);
      if (!result.bytesRead) break;
      count += result.bytesRead;
    }
    if (count > maxBytes) throw new Error('DOCUMENT_LIMIT');
    const after = await handle.stat();
    const final = await lstat(target);
    if (count !== opened.size || !sameFile(opened, after) || !sameFile(opened, final) ||
        final.isSymbolicLink() || await realpath(cursor) !== target) {
      throw new Error('SOURCE_CHANGED');
    }
    let input: string;
    try {
      input = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, count));
    } catch {
      throw new Error('INVALID_UTF8');
    }
    const source = local.split(sep).join('/');
    return Object.freeze({ text: input, source });
  } finally {
    await handle.close();
  }
}
