// useBatchStore.ts — running several snippets together: what is about to run
// and in which order (BatchModal.tsx), and one live row per snippet or step
// while it does (RunResults.tsx). A batch and a group run through
// runBatchList() below; a pipeline has its own runner (lib/pipelineEngine.ts)
// that fills in the same rows.
import { create } from 'zustand';
import type { Snippet, RunResult } from '@shared/types';
import { prettyMaybeJson } from '../lib/prettyJson';
import { joinedOutput, verdict } from '../lib/runRecord';
import { formatDuration } from '@shared/duration';
import { newId, trimOutput, hasAllValues, resolveSnippet, snippetPlaceholders } from '../lib/utils';
import { executeSnippet, overallResult } from '../lib/executeSnippet';
import { applyCaptures } from '../lib/variables';
import { state as legacyState } from '../../modules/state';

/** 'gate' — a pipeline waits there for the user's Continue or Abort; 'aborted' — it got the second. */
export type RowStatus = 'pending' | 'running' | 'ok' | 'error' | 'skipped' | 'not-run' | 'gate' | 'aborted';
export type BatchMode = 'sequential' | 'parallel';

export interface BatchRow {
  id: string;
  /** The row of the group or sub-pipeline this one belongs to. */
  parentId: string | null;
  name: string;
  /** The emoji the user gave the snippet. */
  icon: string;
  status: RowStatus;
  /** The end of its line: "0.29 s", "exit 1 · 9.8 s", "runs on failure". */
  note: string;
  /** What this app has to say about it, as opposed to `output`. */
  text: string;
  /** What the command printed. */
  output: string;
  bodyVisible: boolean;
  startedAt: number;
}

interface BatchState {
  open: boolean;
  view: 'config' | 'results';
  /** It starts without asking for an order or a mode. */
  atOnce: boolean;
  /** What is being run: a group's or pipeline's name, or "Batch run". */
  title: string;
  order: Snippet[];
  mode: BatchMode;
  stopOnError: boolean;
  /** Next to the title while it runs: "3 snippets, in order". */
  detail: string;
  rows: BatchRow[];
  running: boolean;
  startedAt: number;
  finishedAt: number;
}

export const BATCH_TITLE = 'Batch run';

const useStore = create<BatchState>(() => ({
  open: false,
  view: 'config',
  atOnce: false,
  title: BATCH_TITLE,
  order: [],
  mode: 'sequential',
  stopOnError: false,
  detail: '',
  rows: [],
  running: false,
  startedAt: 0,
  finishedAt: 0,
}));

export function useBatchStore(): BatchState {
  return useStore();
}

/** The rows as they are now, for code outside React. */
export function batchRows(): BatchRow[] {
  return useStore.getState().rows;
}

export function showResultsView(): void {
  useStore.setState({ view: 'results' });
}
export function closeBatchModal(): void {
  useStore.setState({ open: false });
}
export function isBatchModalOpen(): boolean {
  return useStore.getState().open;
}
/** True from the start of a batch, group or pipeline run until its last row is done — including while it waits at an approval gate. */
export function isBatchRunning(): boolean {
  return useStore.getState().running;
}

/** Opens the "in which order, one by one or all at once" dialog for `list`. `title` is the group's name, if it is one. */
export function openBatchConfig(list: Snippet[], title: string = BATCH_TITLE): void {
  useStore.setState({ title, order: list.slice(), mode: 'sequential', stopOnError: false, view: 'config', atOnce: false, open: true });
}

/** Runs `list` in the order it is in; all that can still be asked for is values. BatchModal.tsx does it. */
export function runBatchAtOnce(list: Snippet[], title: string): void {
  openBatchConfig(list, title);
  useStore.setState({ atOnce: true });
}

export function setBatchMode(mode: BatchMode): void {
  useStore.setState({ mode });
}
export function setBatchStopOnError(stopOnError: boolean): void {
  useStore.setState({ stopOnError });
}
export function setBatchOrder(order: Snippet[]): void {
  useStore.setState({ order });
}

// --- A run and its rows, also filled in by lib/pipelineEngine.ts ---

function startRun(detail: string): void {
  useStore.setState({ detail, rows: [], running: true, startedAt: Date.now() });
}
/** A pipeline has nothing to configure: its results open at once. */
export function startPipelineRun(title: string): void {
  startRun('Pipeline is running');
  useStore.setState({ title, view: 'results', open: true });
}
export function finishRun(): void {
  useStore.setState({ running: false, finishedAt: Date.now() });
}

interface NewRow {
  name: string;
  icon?: string | null;
  /** What it waits for. */
  note?: string;
  parentId?: string | null;
}

/** Adds a row for something that hasn't started yet. */
export function addRow({ name, icon, note = 'waiting', parentId = null }: NewRow): string {
  const id = newId('row');
  const row: BatchRow = { id, parentId, name, icon: icon ?? '', status: 'pending', note, text: '', output: '', bodyVisible: true, startedAt: 0 };
  useStore.setState((s) => ({ rows: [...s.rows, row] }));
  return id;
}

function updateRow(id: string, patch: Partial<BatchRow>): void {
  useStore.setState((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}
function durationOf(id: string): number {
  const row = batchRows().find((r) => r.id === id);
  return row ? Date.now() - row.startedAt : 0;
}

export function setRowRunning(id: string): void {
  updateRow(id, { status: 'running', note: 'running', startedAt: Date.now() });
}
function setRowDone(id: string, result: RunResult): void {
  const durationMs = durationOf(id);
  const time = formatDuration(durationMs);
  const ok = result.code === 0;
  const output = joinedOutput(prettyMaybeJson(trimOutput(result.stdout)), trimOutput(result.stderr));
  updateRow(id, {
    status: ok ? 'ok' : 'error',
    note: ok ? time : `${verdict({ ...result, durationMs, expect: null, assertion: null }).short} · ${time}`,
    output,
    text: output ? '' : '(no output)',
  });
}
/** For a row that prints nothing itself: a delay, a group, a sub-pipeline. */
export function setRowEnded(id: string, success: boolean): void {
  const time = formatDuration(durationOf(id));
  updateRow(id, { status: success ? 'ok' : 'error', note: success ? time : `failed · ${time}` });
}
export function setRowSkipped(id: string, reason: string): void {
  updateRow(id, { status: 'skipped', note: 'skipped', text: reason });
}
export function setRowNotRun(id: string, note: string): void {
  updateRow(id, { status: 'not-run', note });
}
export function toggleRowBody(id: string): void {
  useStore.setState((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, bodyVisible: !r.bodyVisible } : r)) }));
}

/** Runs one snippet; its placeholders must already be filled in. `startedBy` is what the history says next to its name. */
export async function runOne(snippet: Snippet, startedBy?: string): Promise<RunResult> {
  return overallResult(await executeSnippet(snippet, { startedBy }));
}

/**
 * Runs `snippet` in its row with the values `known` so far, and adds to them
 * what it captures from its output. Returns null when a value it needs is
 * missing: then it is skipped. Counts the run on the snippet itself; saving
 * that is the caller's.
 */
export async function runInRow(id: string, snippet: Snippet, known: Record<string, string>, run: (resolved: Snippet) => Promise<RunResult>): Promise<RunResult | null> {
  if (!hasAllValues(snippet, known)) {
    const missing = snippetPlaceholders(snippet).filter((name) => !Object.hasOwn(known, name));
    setRowSkipped(id, `It needs a value for ${missing.join(', ')}, and this run didn’t ask for one.`);
    return null;
  }
  setRowRunning(id);
  const result = await run(resolveSnippet(snippet, known));
  setRowDone(id, result);
  Object.assign(known, await applyCaptures(snippet, `${result.stdout}\n${result.stderr}`));
  const saved = legacyState.snippets.find((s) => s.id === snippet.id);
  if (saved) {
    saved.runCount = (saved.runCount || 0) + 1;
    saved.lastRunAt = new Date().toISOString();
  }
  return result;
}

// --- Approval gates (pipelines only) ---
// The answer is waited for outside the store: it belongs to one run in
// progress, and nothing on screen depends on it.
const gateResolvers = new Map<string, (approved: boolean) => void>();

/** Turns the row into a question and waits for the answer. `text` says what follows either way. */
export function askAtGate(id: string, text: string): Promise<boolean> {
  updateRow(id, { status: 'gate', note: 'waiting for you', text });
  return new Promise((resolve) => gateResolvers.set(id, resolve));
}
export function resolveGate(id: string, approved: boolean): void {
  const resolve = gateResolvers.get(id);
  if (!resolve) return;
  gateResolvers.delete(id);
  updateRow(id, { status: approved ? 'ok' : 'aborted', note: approved ? 'you continued' : 'you aborted', text: '' });
  resolve(approved);
}

/**
 * Runs `list`, one by one or all at once, with a live row for each. The
 * caller saves the counters and redraws the list afterwards.
 *
 * `values` holds what the user typed for the {{placeholders}} of the whole
 * list, asked once before the start. An empty value is a value: leaving a
 * field blank is how the user says "nothing here". A value captured from an
 * earlier snippet's output replaces the one typed in.
 */
export async function runBatchList(
  list: Snippet[],
  mode: BatchMode,
  { stopOnError = false, values }: { stopOnError?: boolean; values?: Record<string, string> } = {}
): Promise<{ ran: number; skipped: number; notRun: number }> {
  startRun(`${list.length} snippet${list.length === 1 ? '' : 's'}, ${mode === 'parallel' ? 'all at once' : 'in order'}`);
  const rows = list.map((snippet) => ({ snippet, id: addRow(snippet) }));
  const known = { ...values };
  const { title } = useStore.getState();
  const startedBy = title === BATCH_TITLE ? undefined : `in group ${title}`;
  let ran = 0;
  let notRun = 0;

  async function runRow({ id, snippet }: (typeof rows)[number]): Promise<RunResult | null> {
    const result = await runInRow(id, snippet, known, (resolved) => runOne(resolved, startedBy));
    if (result) ran++;
    return result;
  }

  try {
    if (mode === 'parallel') {
      await Promise.all(rows.map(runRow));
    } else {
      for (let i = 0; i < rows.length; i++) {
        // eslint-disable-next-line no-await-in-loop
        const result = await runRow(rows[i]);
        if (stopOnError && result && result.code !== 0) {
          const rest = rows.slice(i + 1);
          rest.forEach(({ id }) => setRowNotRun(id, 'not run, an earlier one failed'));
          notRun = rest.length;
          break;
        }
      }
    }
  } finally {
    finishRun(); // whatever happened, the results must become closable again
  }
  return { ran, skipped: rows.length - ran - notRun, notRun };
}
