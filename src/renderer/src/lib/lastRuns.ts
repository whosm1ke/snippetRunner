// lastRuns.ts — how each snippet's latest run ended, for the icon and the
// short result in its row. A run made in this window is in state.runs; this
// covers what happened before it opened and what runs without it (schedules,
// triggers), read from the run history already on disk.
import type { HistoryEntry, Snippet } from '@shared/types';
import { wasSkipped } from '../components/Modals/healthIssues';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { formatDuration } from '@shared/duration';

export interface LastRun {
  state: 'ok' | 'error' | 'skipped';
  short: string;
}

let latest = new Map<string, HistoryEntry>();

export async function loadLastRuns(): Promise<void> {
  try {
    const next = new Map<string, HistoryEntry>();
    for (const entry of await window.electronAPI.getHistory()) {
      if (entry.snippetId && !next.has(entry.snippetId)) next.set(entry.snippetId, entry); // newest first
    }
    latest = next;
    bumpSnippetsVersion();
  } catch (err) {
    console.error('Could not read the run history:', err); // the list works without it; History itself says what is wrong
  }
}

/** Judged by the exit code the snippet expects — whether its output was as expected can't be told from the shortened copy in history. */
export function lastRunFrom(entry: HistoryEntry, expect: Snippet['expect']): LastRun {
  if (wasSkipped(entry)) return { state: 'skipped', short: 'not run' };
  const ok = entry.exitCode === (expect?.exitCode ?? 0);
  return { state: ok ? 'ok' : 'error', short: ok ? formatDuration(entry.durationMs) : `exit ${entry.exitCode}` };
}

export function lastRunOf(snippet: Snippet): LastRun | null {
  const entry = latest.get(snippet.id);
  return entry ? lastRunFrom(entry, snippet.expect) : null;
}
