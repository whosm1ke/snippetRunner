// latestResult.ts — how a snippet stands right now: its live process, else
// its run in this window, else the last one in history. The list, the
// command palette and every "pick a snippet" menu show the same answer.
import type { Snippet } from '@shared/types';
import type { RunState } from '../components/shared/StateIcon';
import { state } from '../../modules/state';
import { lastRunOf } from './lastRuns';
import { STATUS_VIEW, showsProcess } from './processEngine';

export interface LatestResult {
  state: RunState;
  /** A word or two for the end of a row: "0.29 s", "exit 1", "running". */
  short: string;
  /** What a screen reader says for the icon, when it is more than the state's own name. */
  label?: string;
}

const LAST_RUN = { ok: 'Last run succeeded', error: 'Last run failed', skipped: 'Last time it was skipped' };

/** Whether what there is to show comes from a background process. After "Run in the background" was switched off, the stopped process's output stays until the first ordinary run replaces it. */
export function isFromProcess(snippet: Snippet): boolean {
  return showsProcess(snippet) || (!state.runs[snippet.id] && Boolean(state.runningProcesses[snippet.id]?.outputBuffer));
}

export function latestResult(snippet: Snippet): LatestResult {
  const fromProcess = isFromProcess(snippet);
  const process = state.runningProcesses[snippet.id];
  if (fromProcess && process && process.status !== 'idle') return STATUS_VIEW[process.status];
  const run = state.runs[snippet.id];
  if (run && !fromProcess) return { state: run.status, short: run.short };
  const last = lastRunOf(snippet);
  return last ? { ...last, label: LAST_RUN[last.state] } : { state: 'idle', short: '' };
}
