// mainSync.ts — keeps the window's copies of the saved data in step with the
// main process: the first read at startup, the changes main makes on its own
// (a scheduled run's counters, a library sync), and data files it could not
// read or write.
//
// Every save from this window sends the whole list, so a copy that has
// fallen behind main's doesn't just look old — saving it puts the old data
// back. That is how a scheduled snippet used to run again after every click
// on a star: its "last run" time went back to what this window remembered.
// Taking a list over never saves it again.
import type { StorageErrorEvent } from '@shared/types';
import { emitGroupsChanged } from './events';
import { errorText } from './errors';
import { loadLastRuns } from './lastRuns';
import { adoptFromMain, loadSnippets } from './snippetsStore';
import { loadVariables } from './variables';
import { dismissToast, showToast } from './toast';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { setPipelines } from '../store/usePipelinesStore';
import { state } from '../../modules/state';

const STORAGE_TOAST_MS = 15_000;

async function loadGroups(): Promise<void> {
  state.groups = await window.electronAPI.getGroups();
  emitGroupsChanged(); // redraws cards so "in group" badges show up on first load, not just after opening Groups
}

async function reloadVariables(): Promise<void> {
  await loadVariables();
  bumpSnippetsVersion();
}

/** How to read a data file again — the "Try again" of a failed read. Files read only when their screen opens (pipelines, history) are read again by opening it again. */
const RELOAD: Record<string, () => Promise<void>> = {
  'snippets.json': loadSnippets,
  'groups.json': loadGroups,
  'variables.json': reloadVariables,
};

function reportStorageError({ file, operation, message }: StorageErrorEvent): void {
  // The same failure can also reject the call that caused it. One id per
  // file and operation keeps that to one toast.
  const id = `storage-${operation}-${file}`;
  const reload = operation === 'read' ? RELOAD[file] : undefined;
  const retry = reload && (() => void tryRead(file, reload));
  showToast(message, 'error', retry && 'Try again', retry, { id, duration: STORAGE_TOAST_MS });
}

async function tryRead(file: string, read: () => Promise<void>): Promise<void> {
  try {
    await read();
    dismissToast(`storage-read-${file}`);
  } catch (err) {
    console.error(`Could not read ${file}:`, err);
    reportStorageError({ file, operation: 'read', message: errorText(err) });
  }
}

/** Subscribes to main's changes and does the first read of everything. Resolves once the snippets are on screen (or their error is). */
export async function startMainSync(): Promise<void> {
  window.electronAPI.onSnippetsChanged((snippets) => {
    adoptFromMain(snippets);
    void loadLastRuns(); // main changes the list after it ran something
  });
  window.electronAPI.onGroupsChanged((groups) => {
    state.groups = groups;
    emitGroupsChanged();
  });
  window.electronAPI.onPipelinesChanged(setPipelines);
  // onVariablesRefreshed is useVariablesStore.ts's.
  window.electronAPI.onStorageError(reportStorageError);

  void tryRead('groups.json', loadGroups);
  void tryRead('variables.json', reloadVariables);
  await loadSnippets(); // shows its own error in place of the list
  void loadLastRuns();
}
