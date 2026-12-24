// snippetsStore.ts — the data layer: load/persist/filter/sort/group and
// the three simple mutations (duplicate/delete/pin) that don't need a
// modal. No rendering lives here — persistSnippets() just emits
// 'snippets-changed'; SnippetList.tsx (via useSnippetsVersion) redraws
// itself. Ported from modules/snippets-store.js.
//
// Two rules keep the library safe, both learned from lost data:
// - `state.snippets` is one array for the life of the window. Everything
//   that takes over a saved copy goes through adoptList(), never `=`.
// - Nothing is ever saved before the library has been read. A failed read
//   leaves an empty list on screen, and saving that would wipe the file.
import type { Snippet } from '@shared/types';
import { newId } from './utils';
import { searchSnippets } from './search';
import { nextSelectedIndex } from './selection';
import { emitSnippetsChanged, onSnippetsChanged } from './events';
import { adoptList } from './adoptList';
import { errorText, ReportedError } from './errors';
import { showToast } from './toast';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { state } from '../../modules/state';

export type SortMode = 'manual' | 'az' | 'most-used' | 'recent';

const SAVE_ERROR_TOAST = 'storage-write-snippets.json'; // same id mainSync.ts gives main's own report of the same failure, so they replace each other

let saveSeq = 0;
let savesInFlight = 0;
let lastSaved: Snippet[] = []; // what the file holds as far as this window knows — a failed save goes back to it
let missedFromMain: Snippet[] | null = null;
let knownList: Snippet[] = state.snippets;

// Settings (import, library sync) puts a list main has just saved straight
// into state.snippets. It counts as loaded and saved from here on.
onSnippetsChanged(() => {
  if (state.snippets === knownList) return;
  knownList = state.snippets;
  lastSaved = structuredClone(state.snippets);
  state.snippetsStatus = 'ready';
});

/** Reads the library from disk. On failure the list stays empty and `state.snippetsStatus` says why, which is what SnippetList.tsx shows with a "Try again" button. */
export async function loadSnippets(): Promise<void> {
  state.snippetsStatus = 'loading';
  emitSnippetsChanged();
  try {
    adoptFromMain(await window.electronAPI.loadSnippets());
  } catch (err) {
    console.error('Could not load snippets:', err);
    state.snippetsStatus = 'failed';
    state.snippetsError = errorText(err);
    emitSnippetsChanged();
  }
}

/** Takes over a list the main process read or changed. While a save of ours is on its way it is only kept aside: main merges into that save, so the reply is newer — unless the save fails. */
export function adoptFromMain(fresh: Snippet[]): void {
  if (savesInFlight > 0) {
    missedFromMain = fresh;
    return;
  }
  adoptList(state.snippets, fresh);
  lastSaved = structuredClone(state.snippets);
  state.snippetsStatus = 'ready';
  emitSnippetsChanged();
}

/** Puts the last list known to be on disk back on screen. */
function undoUnsavedChange(): void {
  if (missedFromMain) lastSaved = missedFromMain;
  adoptList(state.snippets, structuredClone(lastSaved));
  emitSnippetsChanged();
}

/**
 * Saves state.snippets to disk, then fires 'snippets-changed', which
 * re-derives the visible list. Pass `silent: true` for a change that must
 * not move cards around (the run counter after a run) — cards are still
 * redrawn, but the order and filters stay as they are.
 *
 * On failure the change is undone on screen too, the user is told, and the
 * promise rejects — so a form that awaits this stays open with its text.
 */
export async function persistSnippets({ silent = false }: { silent?: boolean } = {}): Promise<void> {
  if (state.snippetsStatus !== 'ready') {
    undoUnsavedChange();
    const message = "Not saved: your snippets haven't been loaded yet, and saving now would overwrite them.";
    showToast(message, 'error', undefined, undefined, { id: SAVE_ERROR_TOAST });
    throw new ReportedError(message);
  }
  const seq = ++saveSeq;
  savesInFlight++;
  let saved: Snippet[];
  try {
    saved = await window.electronAPI.saveSnippets(state.snippets);
  } catch (err) {
    console.error('Could not save snippets:', err);
    if (seq === saveSeq) undoUnsavedChange();
    const message = `Your change was not saved. ${errorText(err)}`;
    showToast(message, 'error', undefined, undefined, { id: SAVE_ERROR_TOAST });
    throw new ReportedError(message);
  } finally {
    savesInFlight--;
    if (savesInFlight === 0) missedFromMain = null;
  }
  // A newer save already carries this one's change; its own reply is the one to take over.
  if (seq === saveSeq) {
    adoptList(state.snippets, saved);
    lastSaved = structuredClone(state.snippets);
  }
  if (silent) bumpSnippetsVersion();
  else emitSnippetsChanged();
}

function comparatorFor(mode: SortMode): (a: Snippet, b: Snippet) => number {
  switch (mode) {
    case 'az':
      return (a, b) => a.name.localeCompare(b.name);
    case 'most-used':
      return (a, b) => (b.runCount || 0) - (a.runCount || 0);
    case 'recent':
      return (a, b) => new Date(b.lastRunAt || 0).getTime() - new Date(a.lastRunAt || 0).getTime();
    default:
      return () => 0; // manual: preserve original relative order
  }
}

export function sortSnippets(list: Snippet[], mode: SortMode): Snippet[] {
  const pinned = list.filter((s) => s.pinned);
  const rest = list.filter((s) => !s.pinned);
  const cmp = comparatorFor(mode);
  pinned.sort(cmp);
  rest.sort(cmp);
  return [...pinned, ...rest];
}

export function regroupByTag(list: Snippet[]): Snippet[] {
  const tags = Array.from(new Set(list.map((s) => s.tag.toLowerCase()))).sort();
  const result: Snippet[] = [];
  tags.forEach((t) => result.push(...list.filter((s) => s.tag.toLowerCase() === t)));
  return result;
}

/** True only when the visible list is the plain, unfiltered manual order — the only state where drag-to-reorder makes sense. */
export function isReorderable(searchValue: string): boolean {
  return state.sortMode === 'manual' && !state.groupView && !state.activeTag && !searchValue.trim() && !state.selectMode;
}

let lastQuery = '';
let lastTag: string | null = null;

/** Recomputes state.filtered/selectedIndex from state.snippets + the current filters. Does not render — SnippetList.tsx does that on 'snippets-changed' (via refresh()) or when called directly after a filter-only UI change (search/tag/sort/group). */
export function applyFilter(searchValue: string): void {
  const query = searchValue.trim();
  let list = (state.snippets as Snippet[]).slice();

  // The last snippet with the active tag was deleted or retagged: its chip
  // is gone, so leaving the filter on would show an empty list with nothing
  // to switch off.
  if (state.activeTag && !list.some((s) => s.tag.toLowerCase() === state.activeTag)) state.activeTag = null;
  if (query) {
    // Relevance ranking wins over state.sortMode while actively
    // searching — az/most-used/recent describe how to browse the *whole*
    // library, not how to rank one search's own results. Pinned-first still
    // applies on top, bucketed exactly like sortSnippets does for every
    // other mode, just ranked by relevance *within* each bucket instead of
    // by the sort comparator.
    const ranked = searchSnippets(list, query);
    list = [...ranked.filter((s) => s.pinned), ...ranked.filter((s) => !s.pinned)];
  } else {
    list = sortSnippets(list, state.sortMode as SortMode);
  }
  state.found = list;
  if (state.activeTag) list = list.filter((s) => s.tag.toLowerCase() === state.activeTag);

  if (state.groupView) list = regroupByTag(list);

  const previous = { id: state.filtered[state.selectedIndex]?.id ?? null, index: state.selectedIndex };
  state.filtered = list;
  const changed = query !== lastQuery ? 'search' : state.activeTag !== lastTag ? 'tag' : null;
  state.selectedIndex = nextSelectedIndex(list.map((s) => s.id), previous, changed);
  lastQuery = query;
  lastTag = state.activeTag;
}

export async function togglePin(id: string): Promise<void> {
  const target = (state.snippets as Snippet[]).find((s) => s.id === id);
  if (target) target.pinned = !target.pinned;
  await persistSnippets();
}

export async function setFolder(id: string, folder: string): Promise<void> {
  const target = state.snippets.find((s) => s.id === id);
  if (target) target.cwd = folder;
  await persistSnippets({ silent: true });
}

/** Moves a snippet to where another one is in the manual order (drag & drop). Works on the raw list, not the visible one, which in manual mode still shows pinned snippets first. */
export async function moveSnippet(id: string, targetId: string): Promise<void> {
  const from = state.snippets.findIndex((s) => s.id === id);
  const to = state.snippets.findIndex((s) => s.id === targetId);
  if (from < 0 || to < 0 || from === to) return;
  const [moved] = state.snippets.splice(from, 1);
  state.snippets.splice(to, 0, moved);
  await persistSnippets();
}

/** Counts a finished run of snippet `id`. Doesn't save — a batch saves once at the end. */
export function countRun(id: string): void {
  const target = state.snippets.find((s) => s.id === id);
  if (!target) return;
  target.runCount = (target.runCount || 0) + 1;
  target.lastRunAt = new Date().toISOString();
}

/** A copy of `source` as a new, independent snippet. */
export function copyOfSnippet(source: Snippet, now: Date): Snippet {
  return {
    ...structuredClone(source),
    id: newId('snip'),
    name: `${source.name} (copy)`,
    pinned: false,
    runCount: 0,
    lastRunAt: null,
    // "Never ran" would make the scheduler start the copy within seconds;
    // its first run belongs at the next slot instead.
    schedule: source.schedule && { ...source.schedule, lastRunAt: now.toISOString() },
    // The copy is the user's own. Still marked as the library's, the next
    // sync or unsubscribe would delete it along with the edits made to it.
    externalSource: null,
  };
}

export async function duplicateSnippet(id: string): Promise<Snippet | null> {
  const index = state.snippets.findIndex((s) => s.id === id);
  if (index < 0) return null;
  const copy = copyOfSnippet(state.snippets[index], new Date());
  state.snippets.splice(index + 1, 0, copy);
  await persistSnippets();
  return copy;
}

/** Removes a snippet and persists; returns {removed, index} so the caller can offer Undo. */
export async function deleteSnippet(id: string): Promise<{ removed: Snippet; index: number } | null> {
  const snippets = state.snippets as Snippet[];
  const idx = snippets.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  const [removed] = snippets.splice(idx, 1);
  await persistSnippets();
  return { removed, index: idx };
}

export async function undoDelete(removed: Snippet, index: number): Promise<void> {
  if (state.snippets.some((s) => s.id === removed.id)) return; // a double click on Undo
  (state.snippets as Snippet[]).splice(index, 0, removed);
  await persistSnippets();
}
