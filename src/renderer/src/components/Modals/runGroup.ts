// runGroup.ts — "Run" on a saved group, from the Groups and the Schedule
// screens alike: resolve its members, hand them to the batch dialog, and
// count the run once it really starts.
import { useEffect } from 'react';
import type { Snippet, Group } from '@shared/types';
import { showToast } from '../../lib/toast';
import { bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { openBatchConfig, useBatchStore } from '../../store/useBatchStore';
import { state } from '../../../modules/state';

// The group whose members are in the batch dialog, not started yet.
let waitingToStart: string | null = null;

export function runGroup(group: Group): void {
  const list = group.snippetIds.map((id) => (state.snippets as Snippet[]).find((s) => s.id === id)).filter((s): s is Snippet => Boolean(s));
  if (list.length === 0) {
    showToast('This group has no snippets left to run — edit it first', 'error');
    return;
  }
  waitingToStart = group.id;
  // Deliberately does NOT close the screen first — `.modal-overlay` (the batch
  // config/results modal) renders above `.screen` (see style.css), so it
  // layers correctly on top and closing it lands you right back where you
  // started, instead of the main snippet list.
  openBatchConfig(list);
}

async function countRun(groupId: string): Promise<void> {
  const lastRunAt = new Date().toISOString();
  try {
    state.groups = await window.electronAPI.saveGroups((state.groups as Group[]).map((g) => (g.id === groupId ? { ...g, runCount: g.runCount + 1, lastRunAt } : g)));
    bumpSnippetsVersion();
  } catch (err) {
    console.error('Could not save the run count of a group:', err); // a nice-to-have counter, not worth interrupting the run for
  }
}

/**
 * Counts a group's run when the batch dialog goes from "configure" to
 * "results", and forgets it when the dialog is cancelled. It used to be
 * counted on opening, so Cancel left "run 1× · just now" on the card.
 * Used once, by GroupsModal.tsx, which stays mounted for the app's lifetime.
 */
export function useCountGroupRuns(): void {
  const { open, view } = useBatchStore();
  useEffect(() => {
    if (!waitingToStart) return;
    if (!open) waitingToStart = null;
    else if (view === 'results') {
      void countRun(waitingToStart);
      waitingToStart = null;
    }
  }, [open, view]);
}
