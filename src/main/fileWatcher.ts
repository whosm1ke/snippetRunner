// fileWatcher.ts — the optional file-watch triggers (Settings → Triggers):
// run a snippet whenever a saved path changes. One `fs.watch` per enabled
// trigger, keyed by the trigger's own id (not the path — two triggers could
// watch the same path with different snippets/debounce). `recursive: true`
// is supported on Windows, so a directory watch covers its whole subtree
// without walking it ourselves.
//
// Two things fs.watch doesn't do by itself:
// - The snippet may write into the very folder it is triggered by — a build
//   with its output next to its sources. Changes during its run, and for a
//   moment after, are taken for its own and don't start it again.
// - Once a watched folder is deleted, its watcher stays silent for good, even
//   if the folder comes back (`dist` on every clean build). So the paths are
//   checked every few seconds, and a folder that is new gets a new watcher.
import fs from 'node:fs';
import path from 'node:path';
import { readWatchTriggers } from './storage/watchTriggers';
import { findSnippet } from './storage/snippets';
import { runUnattended } from './unattendedRun';
import type { WatchTrigger } from '@shared/types';

export const timing = {
  settleMs: 1000, // Windows reports a write a little after it happened
  pathCheckMs: 2000,
};

interface Watch {
  trigger: WatchTrigger;
  watcher: fs.FSWatcher | null;
  /** Which folder the watcher is attached to — see folderIdentity(). Null until the path has been there once. */
  folder: string | null;
  debounce: NodeJS.Timeout | null;
  running: boolean;
  quietUntil: number;
  checking: boolean;
}

const watches = new Map<string, Watch>();
let pathCheck: NodeJS.Timeout | null = null;

function detach(watch: Watch): void {
  watch.watcher?.close();
  watch.watcher = null;
}

function stopOne(id: string): void {
  const watch = watches.get(id);
  if (!watch) return;
  watches.delete(id);
  detach(watch);
  if (watch.debounce) clearTimeout(watch.debounce);
}

async function run(watch: Watch): Promise<void> {
  watch.running = true;
  try {
    const { snippetId, paramValues } = watch.trigger;
    const snippet = findSnippet(snippetId);
    if (snippet) await runUnattended(snippet, 'file-watch', true, paramValues);
  } catch (err) {
    console.error('File-watch trigger run failed:', err);
  } finally {
    // In this order: if the run itself replaced the folder, the new one is
    // picked up while its changes still count as the run's own.
    await checkPath(watch);
    watch.running = false;
    watch.quietUntil = Date.now() + timing.settleMs;
  }
}

function onChange(watch: Watch): void {
  if (watch.running || Date.now() < watch.quietUntil) return;
  // Coalesces a burst of change events (a save-triggered rebuild often
  // touches many files at once) into a single run, `debounceMs` after the
  // last one seen.
  if (watch.debounce) clearTimeout(watch.debounce);
  watch.debounce = setTimeout(() => {
    watch.debounce = null;
    void run(watch);
  }, watch.trigger.debounceMs);
}

/** Tells a folder apart from a later one at the same path. For a watched file it's the folder it is in: that is what Windows really watches, and it survives the file being replaced on every save. */
async function folderIdentity(target: string): Promise<string | null> {
  try {
    const stats = await fs.promises.stat(target, { bigint: true });
    const folder = stats.isDirectory() ? stats : await fs.promises.stat(path.dirname(target), { bigint: true });
    return `${folder.ino}:${folder.birthtimeMs}`;
  } catch {
    return null;
  }
}

/** Attaches a watcher if the path is there and the current one isn't attached to it. */
async function checkPath(watch: Watch): Promise<void> {
  if (watch.checking) return;
  watch.checking = true;
  try {
    const target = watch.trigger.path;
    const folder = await folderIdentity(target);
    if (watches.get(watch.trigger.id) !== watch) return; // stopped meanwhile
    if (folder === null || (watch.watcher && folder === watch.folder)) return;
    const cameBack = watch.folder !== null && folder !== watch.folder;
    detach(watch);
    const watcher = fs.watch(target, { recursive: true }, () => onChange(watch));
    watcher.on('error', (err) => {
      console.error(`File watcher for "${target}" failed:`, err);
      if (watch.watcher === watcher) detach(watch); // the next check attaches a new one
    });
    watch.watcher = watcher;
    watch.folder = folder;
    if (cameBack) onChange(watch); // whatever is in it now, nobody saw it arrive
  } catch (err) {
    console.error(`Could not watch "${watch.trigger.path}":`, err);
  } finally {
    watch.checking = false;
  }
}

/** Re-reads the saved trigger list and reconciles live `fs.watch` instances against it — call this after every save, not just at startup. A trigger whose path didn't change keeps its watcher, and with it a run in progress. */
export function syncFileWatchers(): void {
  const active = readWatchTriggers().filter((t) => t.enabled && t.path && t.snippetId);
  const byId = new Map(active.map((t) => [t.id, t]));
  for (const [id, watch] of watches) {
    if (byId.get(id)?.path !== watch.trigger.path) stopOne(id);
  }
  for (const trigger of active) {
    const existing = watches.get(trigger.id);
    if (existing) {
      existing.trigger = trigger;
      continue;
    }
    const watch: Watch = { trigger, watcher: null, folder: null, debounce: null, running: false, quietUntil: 0, checking: false };
    watches.set(trigger.id, watch);
    void checkPath(watch);
  }
  if (watches.size > 0 && !pathCheck) {
    pathCheck = setInterval(() => watches.forEach((watch) => void checkPath(watch)), timing.pathCheckMs);
  } else if (watches.size === 0 && pathCheck) {
    clearInterval(pathCheck);
    pathCheck = null;
  }
}

export function initFileWatchers(): void {
  try {
    syncFileWatchers();
  } catch (err) {
    // A locked trigger list must not keep the rest of the app from starting.
    console.error('Could not start the file-watch triggers:', err);
  }
}

export function stopAllFileWatchers(): void {
  Array.from(watches.keys()).forEach(stopOne);
  if (pathCheck) clearInterval(pathCheck);
  pathCheck = null;
}
