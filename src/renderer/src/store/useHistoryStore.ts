// useHistoryStore.ts — the run-history drawer's data + open/closed state.
import { create } from 'zustand';
import type { HistoryEntry, Snippet } from '@shared/types';
import { state } from '../../modules/state';
import { showToast } from '../lib/toast';
import { planRerun } from './historyRerun';

interface HistoryState {
  open: boolean;
  status: 'loading' | 'ready' | 'failed';
  entries: HistoryEntry[];
  query: string;
  rerunning: string[]; // ids of entries whose command is running again right now
}

const useStore = create<HistoryState>(() => ({ open: false, status: 'loading', entries: [], query: '', rerunning: [] }));

export function useHistoryStore(): HistoryState {
  return useStore();
}

async function loadEntries(): Promise<void> {
  try {
    useStore.setState({ entries: await window.electronAPI.getHistory(), status: 'ready' });
  } catch (err) {
    console.error('Reading run history failed:', err);
    useStore.setState({ status: 'failed' });
  }
}

export async function openHistory(): Promise<void> {
  useStore.setState({ open: true, query: '' });
  await loadEntries();
}

export function closeHistory(): void {
  useStore.setState({ open: false });
}

export function isHistoryOpen(): boolean {
  return useStore.getState().open;
}

export function setHistoryQuery(query: string): void {
  useStore.setState({ query });
}

export async function clearHistory(): Promise<void> {
  try {
    useStore.setState({ entries: await window.electronAPI.clearHistory(), query: '' });
  } catch (err) {
    console.error('Clearing run history failed:', err);
    showToast('Not cleared: the history file is read-only or in use. Try again in a moment.', 'error');
  }
}

/** Runs an entry's command again the way its snippet runs. Resolves to the reason when it can't. */
export async function rerunFromHistory(entry: HistoryEntry): Promise<string | null> {
  if (useStore.getState().rerunning.includes(entry.id)) return null;
  const plan = planRerun(entry, state.snippets as Snippet[], await window.electronAPI.getVariables());
  if (!plan.ok) return plan.reason;

  const { snippet, command, steps } = plan;
  const how = { snippetId: snippet.id, snippetName: snippet.name, cwd: snippet.cwd, shell: snippet.shell, elevated: snippet.elevated, env: snippet.env, ssh: snippet.ssh };
  useStore.setState((s) => ({ rerunning: [...s.rerunning, entry.id] }));
  try {
    const code = steps
      ? (await window.electronAPI.runSequence({ ...how, steps, stopOnError: snippet.stopOnStepError })).overallCode
      : (await window.electronAPI.runCommand({ ...how, command, stdin: snippet.stdin })).code;
    showToast(code === 0 ? `"${snippet.name}" finished successfully` : `"${snippet.name}" failed (exit code ${code})`, code === 0 ? 'info' : 'error');
  } finally {
    useStore.setState((s) => ({ rerunning: s.rerunning.filter((id) => id !== entry.id) }));
    if (isHistoryOpen()) await loadEntries(); // closed meanwhile: don't pop up over whatever the user does now
  }
  return null;
}
