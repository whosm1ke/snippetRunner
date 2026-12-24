// useVariablesStore.ts — the global variables manager: whether it's open, and
// every change it makes to the list. The list itself stays on
// modules/state.ts (state.variables), since ParamForm.tsx, runEngine.ts and
// lib/variables.ts read and write it directly.
//
// The dialog has no Save button: a row is saved when you leave its field or
// close the dialog. What's typed in between lives in `typed` below, keyed by
// variable id, and is applied to the list as it is at the moment of saving —
// a refresh or a captured value can replace the whole list while you type.
import { create } from 'zustand';
import type { Variable } from '@shared/types';
import { state } from '../../modules/state';
import { newId } from '../lib/utils';
import { showToast } from '../lib/toast';
import { bumpSnippetsVersion } from './useSnippetsVersion';
import { applyVariablePatches, tooLongProblem, type VariablePatch } from './variableEdits';

interface VariablesState {
  open: boolean;
  confirmDiscard: boolean; // asked to close with text that is too long to save — VariablesModal.tsx shows the question
  unreadable: boolean; // the file could not be read: there is nothing to show, and saving would replace it
}

const useStore = create<VariablesState>(() => ({ open: false, confirmDiscard: false, unreadable: false }));

let typed = new Map<string, VariablePatch>();
let blankRows: Variable[] = []; // added with "+ Add variable", nothing entered yet
let saves: Promise<void> = Promise.resolve(); // one at a time: each starts from the list the previous one left
let fileIsBehind = false; // the last save failed: the list in memory has more than the file

// Subscribed once for the life of the app, same pattern useSettingsStore.ts
// uses for its own onUpdateStatus push — a change made by the main process
// (a computed variable's background refresh, a scheduled run's capture) has
// no caller waiting on it, so it has to be taken over here.
window.electronAPI.onVariablesRefreshed((variables) => {
  state.variables = variables;
  bumpSnippetsVersion();
});

export function useVariablesStore(): VariablesState {
  return useStore();
}

export function useVariablesOpen(): boolean {
  return useStore((s) => s.open);
}

/** What the dialog lists: the saved variables, then the rows added but still blank. */
export function shownVariables(): Variable[] {
  return [...(state.variables as Variable[]), ...blankRows];
}

type VariableRows = ReturnType<typeof applyVariablePatches>;

function save(change: (saved: Variable[], unsaved: Variable[]) => VariableRows): Promise<void> {
  saves = saves.then(async () => {
    const before = state.variables as Variable[];
    const next = change(before, blankRows);
    blankRows = next.unsaved;
    state.variables = next.saved;
    if (fileIsBehind || JSON.stringify(next.saved) !== JSON.stringify(before)) {
      try {
        state.variables = await window.electronAPI.saveVariables(next.saved);
        fileIsBehind = false;
      } catch (err) {
        console.error('Saving variables failed:', err);
        fileIsBehind = true;
        showToast('Not saved: the variables file is read-only or in use. Your changes are still here — change any field to try again.', 'error');
      }
    }
    bumpSnippetsVersion(); // ParamForm/Card reads state.variables too — keep them fresh
  });
  return saves;
}

/** Remembers a keystroke without saving or redrawing anything. */
export function typeVariable(id: string, patch: VariablePatch): void {
  typed.set(id, { ...typed.get(id), ...patch });
}

export function typedPatch(id: string): VariablePatch | undefined {
  return typed.get(id);
}

/** Saves what's been typed. Text that is too long stays typed-only, with a message in its row: saved, it would be cut. */
export function saveTyped(): Promise<void> {
  const ready = new Map([...typed].filter(([, patch]) => !tooLongProblem(patch)));
  typed = new Map([...typed].filter(([id]) => !ready.has(id)));
  if (typed.size > 0) bumpSnippetsVersion(); // draws the message
  return save((saved, unsaved) => applyVariablePatches(saved, unsaved, ready));
}

export function changeVariable(id: string, patch: VariablePatch): Promise<void> {
  return save((saved, unsaved) => applyVariablePatches(saved, unsaved, new Map([[id, patch]])));
}

export function addVariable(): void {
  blankRows = [...blankRows, { id: newId('var'), name: '', value: '', secret: false, computed: null }];
  bumpSnippetsVersion();
}

export function removeVariable(id: string): Promise<void> {
  typed.delete(id);
  const others = (list: Variable[]) => list.filter((v) => v.id !== id);
  return save((saved, unsaved) => ({ saved: others(saved), unsaved: others(unsaved) }));
}

/** Runs the source snippet of a computed variable now. Resolves to false if the value could not be refreshed. */
export async function refreshVariable(id: string): Promise<boolean> {
  await saveTyped(); // the source may have been picked a moment ago
  const refreshedAt = (list: Variable[]) => list.find((v) => v.id === id)?.computed?.lastRefreshedAt ?? null;
  const before = refreshedAt(state.variables as Variable[]);
  state.variables = await window.electronAPI.refreshComputedVariable(id);
  bumpSnippetsVersion();
  return refreshedAt(state.variables as Variable[]) !== before;
}

export async function openVariables(): Promise<void> {
  // Used to close Settings first and reopen it (reset to its default
  // category) on close — a modules/settings-modal.js leftover from before
  // `.modal-overlay` rendered above `.screen` (see style.css). Now that it
  // does, this can just open on top of whatever's already there (Settings
  // or anything else Variables gets opened from) and leave it alone.
  useStore.setState({ open: true, confirmDiscard: false });
  await saves; // closed a moment ago: the file may not have the last edit yet
  if (!fileIsBehind) {
    try {
      state.variables = await window.electronAPI.getVariables();
      useStore.setState({ unreadable: false });
    } catch (err) {
      console.error('Reading variables failed:', err);
      useStore.setState({ unreadable: true });
    }
  }
  bumpSnippetsVersion(); // ParamForm/Card reads state.variables too — keep them fresh
}

/** Done, Escape, a click outside: saves what's typed and closes. Escape gives the field no chance to notice it's being left, so its text used to be lost. */
export function closeVariables(): void {
  void saveTyped();
  if (typed.size > 0) useStore.setState({ confirmDiscard: true });
  else closeVariablesNow();
}

export function keepEditingVariables(): void {
  useStore.setState({ confirmDiscard: false });
}

export function closeVariablesNow(): void {
  typed.clear();
  blankRows = [];
  useStore.setState({ open: false, confirmDiscard: false });
}

export function isVariablesOpen(): boolean {
  return useStore.getState().open;
}
