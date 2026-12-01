import { constants } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

type FileSnapshot = Pick<BigIntStats, 'dev' | 'ino' | 'size' | 'mtimeNs' | 'ctimeNs'>;

/**
 * Windows Node/libuv can return dev=0 for a path lstat, but the real volume
 * serial for fstat. Only tolerate that exact directional mismatch between
 * a path and an opened handle; never ignore a real device or inode change.
 */
export function sameWorkspaceFile(
  path: FileSnapshot, handle: FileSnapshot, windowsPathToHandle = false,
): boolean {
  const deviceMatches = path.dev === handle.dev ||
    (windowsPathToHandle && path.dev === 0n && handle.dev !== 0n && path.ino !== 0n);
  return deviceMatches && path.ino === handle.ino && path.size === handle.size &&
    path.mtimeNs === handle.mtimeNs && path.ctimeNs === handle.ctimeNs;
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
  const before = await lstat(target, { bigint: true });
  if (!before.isFile()) throw new Error('UNSAFE_SOURCE');
  if (before.size > BigInt(maxBytes)) throw new Error('DOCUMENT_LIMIT');

  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const windows = process.platform === 'win32';
  const handle = await open(target, flags);
  try {
    const opened = await handle.stat({ bigint: true });
    if (!opened.isFile() || !sameWorkspaceFile(before, opened, windows) || await realpath(cursor) !== target) {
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
    const after = await handle.stat({ bigint: true });
    const final = await lstat(target, { bigint: true });
    if (BigInt(count) !== opened.size || !sameWorkspaceFile(opened, after) ||
        !sameWorkspaceFile(before, final) || !sameWorkspaceFile(final, opened, windows) ||
        !final.isFile() || final.isSymbolicLink() || await realpath(cursor) !== target) {
      throw new Error('SOURCE_CHANGED');
    }
    if (windows && before.dev !== opened.dev) {
      // Recover a trustworthy volume identity via a second descriptor instead
      // of accepting a device-less path snapshot as proof of identity.
      const confirmation = await open(target, flags);
      try {
        const confirmed = await confirmation.stat({ bigint: true });
        const latest = await lstat(target, { bigint: true });
        if (!confirmed.isFile() || !sameWorkspaceFile(opened, confirmed) ||
            !latest.isFile() || latest.isSymbolicLink() ||
            !sameWorkspaceFile(final, latest) || await realpath(cursor) !== target) {
          throw new Error('SOURCE_CHANGED');
        }
      } finally { await confirmation.close(); }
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
