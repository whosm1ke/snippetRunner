// runEngine.ts — runs a snippet the way its card does: the command or
// sequence itself, plus its "run before"/"run after" chain, expectations,
// captured values and run counter. Every chain member reports into the same
// record (state.runs, keyed by the snippet the user started) as its own
// section, so one run has one console, in the order things actually ran.
//
// Nothing here touches the DOM: runRecord.ts says what a run's output looks
// like as data, Card/RunOutput.tsx draws it. That is what lets a run finish, and
// show its result later, while its card is filtered out of the list.
import type { Snippet } from '@shared/types';
import { executeSnippet, overallResult } from './executeSnippet';
import { diffStoredOutputs } from './outputDiff';
import { checkExpectation, commandBlocks, copyTextOf, debugBlock, newRunRecord, sequenceBlocks, verdict, type ChainRole, type RunRecord, type RunSection, type Verdict } from './runRecord';
import { snippetPlaceholders, resolveSnippet } from './utils';
import { playTone, maybeNotify } from './appearance';
import { countRun, persistSnippets } from './snippetsStore';
import { applyCaptures } from './variables';
import { showToast } from './toast';
import { isOutputInView } from './outputView';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { useUiStore } from '../store/useUiStore';
import { state } from '../../modules/state';

const MAX_CHAIN_HOPS = 20; // backstop only — `visited` (see runChainMember) is what actually prevents re-running a snippet already seen in this chain

/** Whether a run started by runSnippet() for this snippet hasn't finished yet. */
export function isRunInProgress(snippetId: string): boolean {
  return Boolean(state.runs[snippetId]?.running);
}

/** Takes the output of a finished run off the list; the history keeps it. */
export function forgetRun(snippetId: string): void {
  if (isRunInProgress(snippetId)) return;
  delete state.runs[snippetId];
  bumpSnippetsVersion();
}

interface ChainContext {
  record: RunRecord;
  visited: Set<string>;
  hops: number;
}

interface ChainMemberResult {
  /** Whether whatever comes after it in the chain should run: exit code 0. */
  success: boolean;
  /** False when it was never started because its "run before" failed. */
  ran: boolean;
  verdict: Verdict;
}

function addSection(ctx: ChainContext, snippet: Snippet, role: ChainRole | null): RunSection {
  ctx.record.sections.push({ role, name: snippet.name, status: 'running', blocks: [] });
  return ctx.record.sections[ctx.record.sections.length - 1];
}

/** Runs the snippet at the other end of a before/after link, if it can run without asking for values. */
async function runLinked(id: string | null, role: ChainRole, owner: Snippet, ctx: ChainContext): Promise<{ success: boolean }> {
  const linked = id && state.snippets.find((s) => s.id === id);
  if (!linked || ctx.visited.has(linked.id)) return { success: true };
  if (snippetPlaceholders(linked).length > 0) {
    showToast(`Skipped "Run ${role}" of "${linked.name}" (needs input)${role === 'before' ? ` — running "${owner.name}" anyway` : ''}`, 'error');
    return { success: true };
  }
  return runChainMember(linked, ctx, role);
}

/**
 * Runs one snippet — the one the user started, or a before/after hop reached
 * from it — into its own section. `visited` (shared across the whole call
 * tree via `ctx`) is the real guard against a runBefore/runAfterThis pair
 * pointing at each other; `ctx.hops` is only a hard backstop.
 */
async function runChainMember(snippet: Snippet, ctx: ChainContext, role: ChainRole | null): Promise<ChainMemberResult> {
  if (ctx.visited.has(snippet.id) || ctx.hops++ > MAX_CHAIN_HOPS) return { success: true, ran: false, verdict: { status: 'ok', text: 'Done', note: '', short: '' } };
  ctx.visited.add(snippet.id);
  const showProgress = () => {
    ctx.record.note = ctx.record.sectioned ? `“${snippet.name}”` : '';
    bumpSnippetsVersion();
  };
  showProgress();

  // The "before" snippet goes first, so its section also lands above this one's.
  const before = await runLinked(snippet.runBefore, 'before', snippet, ctx);
  const section = addSection(ctx, snippet, role);
  if (!before.success) {
    section.status = 'skipped';
    section.blocks = [{ kind: 'plain', text: 'Not run.' }];
    showToast(`The snippet before "${snippet.name}" failed — not running "${snippet.name}"`, 'error');
    bumpSnippetsVersion();
    return { success: false, ran: false, verdict: { status: 'error', text: 'Not run', note: 'the snippet that runs before it failed', short: 'not run' } };
  }
  showProgress();

  const devMode = useUiStore.getState().devModeEnabled;
  const startedAt = performance.now();
  const exec = await executeSnippet(snippet, { debug: devMode });
  const durationMs = performance.now() - startedAt;
  const result = overallResult(exec);
  const written = state.snippets.find((s) => s.id === snippet.id)?.steps ?? snippet.steps;
  section.blocks = exec.isSequence ? sequenceBlocks(exec.raw, (written ?? []).slice(0, exec.stepCount)) : commandBlocks(exec.raw);
  if (!exec.isSequence && devMode && exec.raw.debugInfo) section.blocks.push(debugBlock(exec.raw.debugInfo));
  const assertion = checkExpectation(snippet, result);
  const stopReason = exec.isSequence ? exec.raw.steps.at(-1)?.stopReason : exec.raw.stopReason;
  const outcome = verdict({
    code: result.code,
    durationMs,
    expect: snippet.expect,
    assertion,
    stopReason,
    steps: exec.isSequence ? Array.from({ length: exec.stepCount }, (_, i) => exec.raw.steps[i]?.code ?? null) : undefined,
    folder: result.folder,
  });
  if (role === null) ctx.record.offerFolder = outcome.status === 'error' && result.code !== 0 && !stopReason && result.folder !== undefined && !snippet.cwd;
  section.status = outcome.status;
  bumpSnippetsVersion();

  countRun(snippet.id);
  await persistSnippets({ silent: true }).catch(() => {}); // already reported, and the run itself did happen
  await applyCaptures(snippet, `${result.stdout}\n${result.stderr}`);

  const success = result.code === 0;
  if (success) await runLinked(snippet.runAfterThis, 'after', snippet, ctx);
  return { success, ran: true, verdict: outcome };
}

/** For a chain that went well as far as the snippet itself is concerned. */
function chainNote(record: RunRecord): string {
  const failed = record.sections.find((s) => s.status === 'error');
  if (failed) return `${record.note}, but “${failed.name}” failed`;
  return `${record.sections.length} snippets ran in a chain`;
}

/** "What changed", from the two latest entries in history — this run's own is the first. */
async function addDiff(snippetId: string, record: RunRecord): Promise<void> {
  const history = await window.electronAPI.getHistory();
  const [current, previous] = history.filter((h) => h.snippetId === snippetId);
  if (!previous) return;
  record.diff = { ...diffStoredOutputs(previous.stdoutPreview || '', current.stdoutPreview || ''), open: false };
  bumpSnippetsVersion();
}

/**
 * Runs `snippet` into state.runs, with `values` for its placeholders if it
 * has any. Returns null without doing anything while a previous run of the
 * same snippet is still going: a held Enter or a double click must not start
 * it several times.
 */
export async function runSnippet(snippet: Snippet, values: Record<string, string> | null = null): Promise<{ success: boolean; summary: string } | null> {
  if (isRunInProgress(snippet.id)) return null;
  const record = newRunRecord(snippet);
  state.runs[snippet.id] = record;
  bumpSnippetsVersion();

  let ok = false;
  let ran = false;
  try {
    const result = await runChainMember(resolveSnippet(snippet, values), { record, visited: new Set(), hops: 0 }, null);
    Object.assign(record, result.verdict);
    if (record.status === 'ok' && record.sections.length > 1) record.note = chainNote(record);
    ok = record.status === 'ok';
    ran = result.ran;
  } catch (err) {
    console.error('Run failed:', err);
    Object.assign(record, { status: 'error', text: 'Not run', note: 'something went wrong in the app itself', short: 'not run' } satisfies Verdict);
    record.sections.push({ role: null, name: snippet.name, status: 'error', blocks: [{ kind: 'stderr', text: String((err as Error)?.message || err) }] });
  }
  record.running = false;
  record.reveal = isOutputInView(snippet.id);
  record.copyText = copyTextOf(record);
  bumpSnippetsVersion();

  playTone(ok);
  const summary = record.note ? `${record.text}: ${record.note}` : record.text;
  maybeNotify(snippet.name, ok ? 'Finished successfully' : summary);
  if (ran) addDiff(snippet.id, record).catch((err) => console.error(err));
  return { success: ok, summary };
}
