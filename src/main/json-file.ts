// json-file.ts — shared safe JSON read/write for every storage/*.ts module.
// Three real-world failure modes it guards against:
// - a leading UTF-8 BOM (an actual incident — a `Set-Content -Encoding UTF8`
//   write from outside the app once prepended one to snippets.json, and
//   Node's JSON.parse chokes on it at position 0);
// - a file that's just plain corrupt/truncated (disk full, hand-edited
//   badly): kept next to itself as `<name>.corrupt-<timestamp>`, defaults
//   are used instead;
// - a file that exists but can't be read right now (antivirus, a backup
//   tool, another program holding it). That one must NOT fall back to
//   defaults: the next save would replace the user's real data with them.
//   It throws instead, and the file isn't written until a read succeeds.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import writeFileAtomic from 'write-file-atomic';
import { Notification } from 'electron';
import { pushToWindow } from './window-push';
import type { StorageErrorEvent } from '@shared/types';

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** A data file that could not be read or written. `message` is written for the user. */
export class StorageError extends Error {
  readonly file: string;
  readonly operation: 'read' | 'write';
  constructor(filePath: string, operation: 'read' | 'write', message: string, cause: unknown) {
    super(message, { cause });
    this.name = 'StorageError';
    this.file = path.basename(filePath);
    this.operation = operation;
  }
}

// Most locks last milliseconds (a virus scan right after a save), so a few
// short waits get past them. The wait is synchronous on purpose: every
// caller relies on read-modify-write happening without a gap.
const RETRY_DELAYS_MS = [30, 80, 150];

function withRetries<T>(fn: () => T, canRetry: (err: NodeJS.ErrnoException) => boolean): T {
  for (let attempt = 0; ; attempt++) {
    try {
      return fn();
    } catch (err) {
      if (attempt >= RETRY_DELAYS_MS.length || !canRetry(err as NodeJS.ErrnoException)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_DELAYS_MS[attempt]);
    }
  }
}

// Files whose last read failed: writing one of these could erase good data.
const unreadable = new Set<string>();
// What was already reported, so a lock seen by every 30 s scheduler tick is
// announced once, not twice a minute. Cleared when the operation works again.
const reported = new Set<string>();

function fail(filePath: string, operation: 'read' | 'write', message: string, cause: unknown): StorageError {
  const error = new StorageError(filePath, operation, message, cause);
  console.error(`${message} (${filePath})`, cause);
  const key = `${operation}:${filePath}`;
  if (!reported.has(key)) {
    reported.add(key);
    const event: StorageErrorEvent = { file: error.file, operation, message };
    pushToWindow('storage-error', event);
  }
  return error;
}

function readRaw(filePath: string): string | null {
  try {
    const raw = withRetries(() => fs.readFileSync(filePath, 'utf8'), (err) => err.code !== 'ENOENT');
    unreadable.delete(filePath);
    reported.delete(`read:${filePath}`);
    return raw;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      unreadable.delete(filePath);
      return null;
    }
    unreadable.add(filePath);
    throw fail(
      filePath,
      'read',
      `Could not open ${path.basename(filePath)}: another program is using it, or access is denied. Nothing was changed. Close that program and try again.`,
      err
    );
  }
}

const notifiedPaths = new Set<string>();

/** Fires a one-time-per-file native notification so a silent reset isn't invisible to the user. Never throws — notification failures are logged, not propagated. */
function notifyCorruption(filePath: string, backupPath: string | null): void {
  if (notifiedPaths.has(filePath)) return;
  notifiedPaths.add(filePath);
  try {
    if (!Notification.isSupported()) return;
    new Notification({
      title: 'Snippet Runner — a data file was reset',
      body: backupPath
        ? `${path.basename(filePath)} couldn't be read and was reset to defaults. The broken file was kept as ${path.basename(backupPath)}.`
        : `${path.basename(filePath)} couldn't be read and was reset to defaults.`,
    }).show();
  } catch (err) {
    console.error('Failed to show data-corruption notification:', err);
  }
}

const contentHash = (text: string): string => crypto.createHash('sha1').update(text).digest('hex');
// path -> hash of the broken content already copied aside in this session.
const preserved = new Map<string, { hash: string; backupPath: string }>();

/** Copies a broken file aside, once per distinct content — the scheduler re-reads every file each 30 s, and nothing rewrites a broken one until the user saves something. */
function preserveCorrupt(filePath: string, raw: string): string | null {
  const hash = contentHash(raw);
  const known = preserved.get(filePath);
  if (known?.hash === hash) return known.backupPath;
  try {
    const dir = path.dirname(filePath);
    const prefix = `${path.basename(filePath)}.corrupt-`;
    const existing = fs.readdirSync(dir).find((name) => name.startsWith(prefix) && contentHash(fs.readFileSync(path.join(dir, name), 'utf8')) === hash);
    const backupPath = existing ? path.join(dir, existing) : `${filePath}.corrupt-${Date.now()}`;
    if (!existing) {
      fs.copyFileSync(filePath, backupPath);
      console.error(`The broken file was preserved at ${backupPath}`);
    }
    preserved.set(filePath, { hash, backupPath });
    return backupPath;
  } catch (backupErr) {
    console.error('Could not preserve the corrupt file:', backupErr);
    return null;
  }
}

/**
 * Reads and JSON.parses `filePath`. A missing file gives `fallback`. Invalid
 * JSON, or a root shape `validate` rejects, is logged and preserved next to
 * itself (so a reset is never a silent full data loss), then gives
 * `fallback`. A file that exists but can't be opened throws a StorageError.
 */
export function readJsonFileSafe<T>(
  filePath: string,
  fallback: T,
  validate: (parsed: unknown) => boolean = () => true
): T {
  const raw = readRaw(filePath);
  if (raw === null) return fallback;
  try {
    const parsed = JSON.parse(stripBom(raw));
    if (!validate(parsed)) throw new Error('unexpected JSON shape');
    return parsed as T;
  } catch (err) {
    if (preserved.get(filePath)?.hash !== contentHash(raw)) {
      console.error(`Corrupt data in ${filePath}, resetting to defaults:`, (err as Error).message);
    }
    notifyCorruption(filePath, preserveCorrupt(filePath, raw));
    return fallback;
  }
}

/**
 * JSON.stringifies `data` and writes it to `filePath` (creating its parent
 * directory if needed) via write-file-atomic's synchronous API — write to a
 * temp file in the same directory, then rename over the real one, so a
 * crash, power loss, or killed process mid-write can never leave `filePath`
 * itself truncated/corrupt. Every storage module's write function goes
 * through this instead of a bare fs.writeFileSync(path, JSON.stringify(...)).
 * Throws a StorageError on failure, and refuses to replace a file that could
 * not be read last time and still can't be.
 */
export function writeJsonFileAtomic(filePath: string, data: unknown): void {
  if (unreadable.has(filePath)) readRaw(filePath);
  try {
    withRetries(() => {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileAtomic.sync(filePath, JSON.stringify(data, null, 2), 'utf8');
    }, () => true);
    reported.delete(`write:${filePath}`);
  } catch (err) {
    throw fail(
      filePath,
      'write',
      `Could not save ${path.basename(filePath)}: it is read-only, or another program is using it. The last change is not saved. Fix that and try again.`,
      err
    );
  }
}
