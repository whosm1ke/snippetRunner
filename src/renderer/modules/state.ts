// state.ts — the one shared mutable object every other module reads/writes.
// Exported as a single object (not individual `let` bindings) so that
// mutating a property from any module is instantly visible to every other
// module holding the same reference — no getters/setters needed.
import type { Snippet, Variable, Group, ProcessStatusValue } from '@shared/types';
import type { RunRecord } from '../src/lib/runRecord';

export interface RunningProcessEntry {
  status: ProcessStatusValue;
  /** What else to say next to the status: the exit code, which restart this is. */
  note: string;
  outputBuffer: string;
  /** Counts Starts, so output of the current one is never added to a previous one's text. */
  start: number;
  /** Characters received since the last Start, including those already cut from outputBuffer — tells processEngine.ts how much of the buffer a card doesn't show yet. */
  received: number;
  /** The user closed the output panel; stays closed until the next Start. */
  outputClosed: boolean;
  /** Set by a Start: the next time the panel is drawn it scrolls into view. */
  reveal: boolean;
  pid: number | null;
  _restarting?: boolean;
}

export const state = {
  // One array for the life of the window, changed in place — see
  // snippetsStore.ts's header comment. 'ready' = it reflects the file on
  // disk; nothing is saved in any other state.
  snippets: [] as Snippet[],
  snippetsStatus: 'loading' as 'loading' | 'ready' | 'failed',
  snippetsError: '',
  found: [] as Snippet[], // what the search matches, in any category; `filtered` is the part of it the list shows
  filtered: [] as Snippet[],
  selectedIndex: -1,
  dragging: false, // a card or batch row is being moved — with the mouse or the keyboard; arrows, Enter and Escape belong to that
  activeTag: null as string | null,
  editingId: null as string | null, // null = "add" mode in the editor, otherwise the id being edited

  sortMode: localStorage.getItem('snippetRunner.sortMode') || 'manual',
  groupView: localStorage.getItem('snippetRunner.groupView') === '1',

  // Select mode / batch run
  selectMode: false,
  selectedIds: new Set<string>(),
  batchOrder: [] as Snippet[],
  batchModeValue: 'sequential',
  batchStopOnError: false,

  // Snippet-editor transient UI state (schedule type tab)
  scheduleTypeValue: 'interval',

  variables: [] as Variable[],
  variablesLoaded: false, // false = never read successfully, so `variables` must not be saved over the file

  groups: [] as Group[],
  editingGroupId: null as string | null, // null = "new group" mode in the group editor, otherwise the id being edited

  // Pipelines (saved list + the working copy being edited) moved to
  // src/renderer/src/store/usePipelinesStore.ts and PipelinesModal.tsx's
  // own local component state (Phase 10) — nothing else in the app ever
  // read state.pipelines*, so it's fully local there now, not split
  // against this object the way groups/variables still are.

  // update-status moved to src/renderer/src/store/useSettingsStore.ts
  // (Phase 8) — same "kept fresh even while Settings is closed" reasoning
  // as before, just in a real store now.

  // Live state for background-process snippets, keyed by snippetId:
  // {status, outputBuffer (a string, capped — see processEngine.ts), pid}.
  // Lives here (not in any card's DOM) specifically because SnippetList.tsx's
  // full-list re-render can happen (search, sort, an edit elsewhere, groups
  // changing…) faster than a long-lived background process's output.
  // Card.tsx reads this to decide Start-vs-Stop and to pre-populate the
  // output panel; processEngine.ts's onProcessOutput/onProcessStatus
  // listeners update it and opportunistically patch the *current* DOM if
  // that card happens to be rendered right now.
  runningProcesses: {} as Record<string, RunningProcessEntry>,

  // The latest one-shot run of each snippet, keyed by snippetId: status and
  // output. Here for the same reason as runningProcesses above — a card
  // disappears the moment a search or tag filter hides it, and a command
  // that is still running (or its result) must not disappear with it.
  // runEngine.ts writes it, runView.ts draws it.
  runs: {} as Record<string, RunRecord>,

  // Appearance/behavior settings (theme, accent, density, blur, uiScale,
  // sound, notifications, devMode) moved to src/renderer/src/store/useUiStore.ts
  // (Phase 8) — a real Zustand store, not a plain object, since Settings
  // (their one and only writer) is itself React now. That store's
  // localStorage keys are the exact same ones this object used to read
  // (snippetRunner.theme, snippetRunner.accent, …), so an existing
  // install's saved preferences carry over untouched.
};

export const ICON_PRESETS = ['⚡', '🚀', '🔧', '🌐', '🖥️', '💾', '🔩', '📦', '🛡️', '🐙', '📁', '🔥', '⭐', '🧪', '📊', '🧹'];
