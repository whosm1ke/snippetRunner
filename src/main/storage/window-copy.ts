// storage/window-copy.ts — guards the window's own copy of each list. The
// window loads a list once and later saves all of it back, so a list it
// could NOT load (the file was locked at that moment) is an empty copy, and
// saving that would erase the real file. This remembers which lists the
// window is missing, refuses saves of those, and delivers them as soon as
// the file can be read again.
import fs from 'node:fs';
import { SNIPPETS_FILE, GROUPS_FILE, PIPELINES_FILE, VARIABLES_FILE, WATCH_TRIGGERS_FILE } from '../paths';
import { pushToWindow } from '../window-push';
import { readSnippets } from './snippets';
import { readGroups } from './groups';
import { readPipelines } from './pipelines';
import { readVariables } from './variables';
import { readWatchTriggers } from './watchTriggers';

const LISTS = {
  snippets: { file: SNIPPETS_FILE, read: readSnippets, channel: 'snippets-changed' },
  groups: { file: GROUPS_FILE, read: readGroups, channel: 'groups-changed' },
  pipelines: { file: PIPELINES_FILE, read: readPipelines, channel: 'pipelines-changed' },
  variables: { file: VARIABLES_FILE, read: readVariables, channel: 'variables-refreshed' },
  // No channel: Settings loads these each time it is opened, so its next
  // successful load is what clears them.
  'file-watch triggers': { file: WATCH_TRIGGERS_FILE, read: readWatchTriggers, channel: null },
} as const;
export type WindowList = keyof typeof LISTS;

const RETRY_MS = 1500;
const missing = new Set<WindowList>();
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function canOpen(file: string): boolean {
  try {
    fs.closeSync(fs.openSync(file, 'r'));
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

function scheduleRetry(): void {
  if (retryTimer || ![...missing].some((name) => LISTS[name].channel)) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    for (const name of missing) {
      const { file, read, channel } = LISTS[name];
      if (!channel || !canOpen(file)) continue;
      try {
        const list = read();
        missing.delete(name);
        pushToWindow(channel, list);
      } catch {
        // Locked again between the check and the read — the next round gets it.
      }
    }
    scheduleRetry();
  }, RETRY_MS);
  retryTimer.unref?.();
}

/** Reads a list for the window's load-/get- request. */
export function loadForWindow<K extends WindowList>(name: K): ReturnType<(typeof LISTS)[K]['read']> {
  try {
    const list = LISTS[name].read() as ReturnType<(typeof LISTS)[K]['read']>;
    missing.delete(name);
    return list;
  } catch (err) {
    missing.add(name);
    scheduleRetry();
    throw err;
  }
}

/** Call before saving a list that came from the window. */
export function assertWindowHasList(name: WindowList): void {
  if (!missing.has(name)) return;
  throw new Error(
    `Not saved: the ${name} could not be loaded because another program is using their file, and saving now would erase what is in it. ${
      LISTS[name].channel ? 'They will appear as soon as that program lets go of it.' : 'Close that program, then open this screen again.'
    }`
  );
}
