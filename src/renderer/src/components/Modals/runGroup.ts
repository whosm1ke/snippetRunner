// runGroup.ts — "Run" on a saved group, from the Groups and the Schedule
// screens alike: resolve its members, hand them to the batch dialog, and
// count the run once it really starts.
import { useEffect } from 'react';
import type { Snippet, Group } from '@shared/types';
import { showToast } from '../../lib/toast';
import { NO_NAME } from '../../lib/pipelineText';
import { bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { openBatchConfig, runBatchAtOnce, useBatchStore } from '../../store/useBatchStore';
import { state } from '../../../modules/state';

// The group whose members are in the batch dialog, not started yet.
let waitingToStart: string | null = null;

export function groupMembers(group: Group): Snippet[] {
  return group.snippetIds.map((id) => state.snippets.find((s) => s.id === id)).filter((s): s is Snippet => Boolean(s));
}

/** In the order saved in the group, or — with `choose` — after asking for another one. */
export function runGroup(group: Group, choose = false): void {
  const members = groupMembers(group);
  if (members.length === 0) {
    showToast('This group has no snippets left to run. Edit it first.', 'error');
    return;
  }
  waitingToStart = group.id;
  (choose ? openBatchConfig : runBatchAtOnce)(members, group.name || NO_NAME.group);
}

async function countRun(groupId: string): Promise<void> {
  const lastRunAt = new Date().toISOString();
  try {
    state.groups = await window.electronAPI.saveGroups(state.groups.map((g) => (g.id === groupId ? { ...g, runCount: g.runCount + 1, lastRunAt } : g)));
    bumpSnippetsVersion();
  } catch (err) {
    console.error('Could not save the run count of a group:', err); // a nice-to-have counter, not worth interrupting the run for
  }
}

/**
 * Counts a group's run when the batch dialog goes from "configure" to
 * "results", and forgets it when the dialog is cancelled. It used to be
 * counted on opening, so Cancel left "ran once, just now" on the group.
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
