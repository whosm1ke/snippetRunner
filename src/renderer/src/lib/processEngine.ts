// processEngine.ts — start/stop/restart for background-process snippets
// (see shell/process-manager.ts on the main side) and the live streaming of
// their output into a card. Ported from modules/process-engine.js — the
// document.querySelector + state.runningProcesses buffer pattern is kept
// deliberately unchanged (not rewritten into React state) per the
// migration plan: state.runningProcesses[snippetId] stays the source of
// truth, and output chunks patch the *currently rendered* card's DOM
// directly (a live query, not a captured ref) so a chunk arriving while
// the card isn't mounted (filtered out, mid-rebuild) isn't lost — the next
// syncCardBackgroundUI() call (Card.tsx calls it on every render for a
// background snippet) picks up the buffer. Rewriting this into per-chunk
// setState would risk exactly the re-render storm this design avoids for
// a chatty process like `tail -f` or a dev server.
import type { Snippet, ProcessStatusValue, ProcessOutputEvent, ProcessStatusEvent } from '@shared/types';
import { iconSvg } from './icons';
import { showToast } from './toast';
import { errorText } from './errors';
import { playTone, maybeNotify } from './appearance';
import { resolveSnippet } from './utils';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { state, type RunningProcessEntry } from '../../modules/state';

// Cap how much output we keep per background snippet — a `tail -f` or dev
// server can log forever; without a cap this would grow without bound for
// as long as the app stays open.
const MAX_BUFFER_CHARS = 200_000;
// The panel may grow a little past the buffer before it is cut back, so that
// a busy process doesn't rewrite the whole text for every new line.
const MAX_PANEL_CHARS = MAX_BUFFER_CHARS * 1.25;

export const STATUS_LABEL: Record<ProcessStatusValue, string> = {
  idle: 'Idle',
  starting: 'Starting…',
  running: 'Running',
  stopped: 'Stopped',
  exited: 'Exited (0)',
  crashed: 'Crashed',
  restarting: 'Crashed — restarting…',
  'restart-limit': 'Crash-looped — gave up',
  error: 'Error',
};

const STATUS_DOT_CLASS: Record<ProcessStatusValue, string> = {
  starting: 'running',
  running: 'running',
  restarting: 'running',
  exited: 'ok',
  stopped: '',
  idle: '',
  crashed: 'error',
  error: 'error',
  'restart-limit': 'error',
};

export function isRunningStatus(status: ProcessStatusValue | undefined): boolean {
  return status === 'starting' || status === 'running' || status === 'restarting';
}

export function isProcessRunning(snippetId: string): boolean {
  return isRunningStatus(state.runningProcesses[snippetId]?.status);
}

/** Whether the card shows this snippet's process rather than a one-shot run. True for as long as the process lives even if "Run as a background process" was switched off meanwhile — otherwise nothing in the app could stop it any more. */
export function showsProcess(snippet: Snippet): boolean {
  return snippet.background || isProcessRunning(snippet.id);
}

function ensureEntry(snippetId: string): RunningProcessEntry {
  return (state.runningProcesses[snippetId] ??= { status: 'idle', outputBuffer: '', start: 0, received: 0, outputClosed: false, pid: null });
}

function clearOutput(entry: RunningProcessEntry): void {
  entry.outputBuffer = '';
  entry.start++;
  entry.received = 0;
  entry.outputClosed = false;
}

function findCard(snippetId: string): HTMLElement | null {
  return document.querySelector(`.card[data-snippet-id="${CSS.escape(snippetId)}"]`);
}

const drawn = new WeakMap<HTMLElement, { entry: RunningProcessEntry; start: number; received: number }>();

/** Brings an output panel up to date with `entry`: adds just the new text when it can, so reading, scrolling back and selecting in it keep working while more arrives. */
function drawOutput(body: HTMLElement, entry: RunningProcessEntry): void {
  const last = drawn.get(body);
  // `shows` tells apart this module's text from a one-shot run's (runView.ts) in the same panel.
  const continues = body.dataset.shows === 'process' && last?.entry === entry && last.start === entry.start;
  const missing = entry.received - (continues ? last.received : 0);
  if (continues && missing === 0) return;

  // Follow the output only while the reader is at its end.
  const atEnd = !continues || body.scrollHeight - body.scrollTop - body.clientHeight < 24;
  const text = body.firstChild;
  if (continues && text instanceof Text && missing <= entry.outputBuffer.length && text.length + missing <= MAX_PANEL_CHARS) {
    text.appendData(entry.outputBuffer.slice(-missing));
  } else {
    body.textContent = entry.outputBuffer;
  }
  body.dataset.shows = 'process';
  drawn.set(body, { entry, start: entry.start, received: entry.received });
  if (atEnd) body.scrollTop = body.scrollHeight;
}

/** Patches an already-rendered card's Start/Stop label, Restart's disabled state, and the output header/body to match state.runningProcesses[snippetId]. No-ops if the card isn't currently rendered; state is still updated by the caller either way, so the next real render picks it up. */
export function syncCardBackgroundUI(card: HTMLElement | null, snippetId: string): void {
  if (!card) return;
  const entry = ensureEntry(snippetId);
  const running = isRunningStatus(entry.status);

  const startStopBtn = card.querySelector<HTMLButtonElement>('.bg-startstop-btn');
  if (startStopBtn) {
    startStopBtn.className = `btn btn-small ${running ? 'btn-danger' : 'btn-primary'} bg-startstop-btn`;
    startStopBtn.innerHTML = running ? `${iconSvg('stop')}<span>Stop</span>` : `${iconSvg('play')}<span>Start</span>`;
  }
  const restartBtn = card.querySelector<HTMLButtonElement>('.bg-restart-btn');
  if (restartBtn) restartBtn.disabled = !running;

  const output = card.querySelector<HTMLElement>('.card-output');
  if (!output) return;
  output.querySelector('.status-dot')!.className = `status-dot ${STATUS_DOT_CLASS[entry.status] || ''}`;
  output.querySelector('.status-text')!.textContent = STATUS_LABEL[entry.status] || entry.status;
  output.querySelector<HTMLElement>('.copy-output-btn')!.hidden = !entry.outputBuffer;
  output.hidden = entry.outputClosed || (entry.status === 'idle' && !entry.outputBuffer);
  if (!output.hidden) drawOutput(output.querySelector<HTMLElement>('.card-output-body')!, entry);
}

const redrawQueue = new Set<string>();

/** Redraws at most once per frame, however many chunks arrive in between. */
function queueRedraw(snippetId: string): void {
  if (redrawQueue.size === 0) {
    requestAnimationFrame(() => {
      const ids = [...redrawQueue];
      redrawQueue.clear();
      ids.forEach((id) => syncCardBackgroundUI(findCard(id), id));
    });
  }
  redrawQueue.add(snippetId);
}

function onProcessOutput({ snippetId, chunk }: ProcessOutputEvent): void {
  const entry = ensureEntry(snippetId);
  entry.outputBuffer = (entry.outputBuffer + chunk).slice(-MAX_BUFFER_CHARS);
  entry.received += chunk.length;
  queueRedraw(snippetId);
}

function onProcessStatus(data: ProcessStatusEvent): void {
  const { snippetId, status } = data;
  const entry = ensureEntry(snippetId);
  if ('pid' in data) entry.pid = data.pid ?? null;
  // A fresh Start (not a crash-triggered auto-restart) clears the old
  // output — otherwise a second run would look like it's continuing the
  // first one's log instead of starting clean.
  if (status === 'starting' && !entry._restarting) clearOutput(entry);
  entry._restarting = status === 'restarting';
  setStatus(snippetId, status);

  const snippet = state.snippets.find((s) => s.id === snippetId);
  const name = snippet ? snippet.name : snippetId;
  switch (status) {
    case 'crashed':
      showToast(`"${name}" crashed (exit ${data.code})`, 'error');
      playTone(false);
      maybeNotify(name, 'Background process crashed');
      break;
    case 'exited':
      playTone(true);
      maybeNotify(name, 'Background process exited on its own');
      break;
    case 'restarting':
      showToast(`"${name}" crashed — restarting (attempt ${data.attempt}/${data.max})…`, 'error');
      break;
    case 'restart-limit':
      showToast(`"${name}": ${data.message}`, 'error');
      maybeNotify(name, data.message || '');
      break;
    case 'error':
      showToast(`"${name}": ${data.message}`, 'error');
      break;
    default:
      break;
  }
}

function setStatus(snippetId: string, status: ProcessStatusValue): void {
  const entry = ensureEntry(snippetId);
  const wasRunning = isRunningStatus(entry.status);
  entry.status = status;
  syncCardBackgroundUI(findCard(snippetId), snippetId);
  // Card.tsx chooses between Run and Start/Stop by whether a process is alive.
  if (wasRunning !== isRunningStatus(status)) bumpSnippetsVersion();
}

window.electronAPI.onProcessOutput(onProcessOutput);
window.electronAPI.onProcessStatus(onProcessStatus);

/** Seeds state.runningProcesses from whatever's actually still alive in the main process — called once at app boot. Needed because the main process (and any background children it spawned) survives a renderer-only reload/crash even though the renderer's own JS state doesn't; without this, a fresh renderer would show a still-running dev server as idle. */
export async function bootstrapRunningProcesses(): Promise<void> {
  const list = await window.electronAPI.listProcesses();
  list.forEach(({ snippetId, status, pid }) => {
    const entry = ensureEntry(snippetId);
    entry.status = status;
    entry.pid = pid;
  });
  bumpSnippetsVersion();
}

/** Starts `snippet` as a background process, with `values` filled in for its placeholders. */
export async function startBackground(snippet: Snippet, values: Record<string, string> | null): Promise<void> {
  if (isProcessRunning(snippet.id)) return;
  const { command, cwd, shell, env, stdin, ssh, autoRestart } = resolveSnippet(snippet, values);
  clearOutput(ensureEntry(snippet.id));
  setStatus(snippet.id, 'starting');
  const res = await window.electronAPI
    .startProcess({ snippetId: snippet.id, command, cwd, shell, env, stdin, ssh, autoRestart })
    .catch((err) => ({ ok: false, error: errorText(err) }));
  if (res.ok) return;
  setStatus(snippet.id, (await liveStatus(snippet.id)) ?? 'error');
  showToast(res.error || 'Could not start the process', 'error');
}

/** The status of this snippet's process if main has one alive, otherwise null. */
async function liveStatus(snippetId: string): Promise<ProcessStatusValue | null> {
  const found = (await window.electronAPI.listProcesses()).find((p) => p.snippetId === snippetId);
  return found && isRunningStatus(found.status) ? found.status : null;
}

export async function stopBackground(snippet: Snippet): Promise<void> {
  const res = await window.electronAPI.stopProcess(snippet.id).catch((err) => ({ ok: false, error: errorText(err) }));
  // Main reports "stopped" when the process exits. Between a crash and its
  // automatic restart there is no process and so no such report; the card
  // would keep offering a Stop button with nothing left to stop. So ask.
  const live = await liveStatus(snippet.id);
  if (!live && isProcessRunning(snippet.id)) setStatus(snippet.id, 'stopped');
  if (live && !res.ok) showToast(res.error || 'Could not stop the process', 'error');
}

export async function restartBackground(snippet: Snippet): Promise<void> {
  const res = await window.electronAPI.restartProcess(snippet.id);
  if (!res.ok) showToast(res.error || 'Could not restart the process', 'error');
}
