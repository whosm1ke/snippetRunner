// processEngine.ts — start/stop/restart for background-process snippets
// (see shell/process-manager.ts on the main side) and the live streaming of
// their output into the page. state.runningProcesses[snippetId] is the
// source of truth. A change of status redraws the list like any other
// change; output does not: a chatty process (`tail -f`, a dev server) would
// redraw everything for every line, so its text goes straight into the
// panels that ProcessOutput.tsx has attached.
import type { Snippet, ProcessStatusValue, ProcessOutputEvent, ProcessStatusEvent } from '@shared/types';
import { showToast } from './toast';
import { errorText } from './errors';
import { playTone, maybeNotify } from './appearance';
import { isOutputInView, isOutputOnScreen } from './outputView';
import { resolveSnippet } from './utils';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { state, type RunningProcessEntry } from '../../modules/state';
import type { RunState } from '../components/shared/StateIcon';

// Cap how much output we keep per background snippet — a `tail -f` or dev
// server can log forever; without a cap this would grow without bound for
// as long as the app stays open.
const MAX_BUFFER_CHARS = 200_000;
// The panel may grow a little past the buffer before it is cut back, so that
// a busy process doesn't rewrite the whole text for every new line.
const MAX_PANEL_CHARS = MAX_BUFFER_CHARS * 1.25;

export const STATUS_VIEW: Record<ProcessStatusValue, { state: RunState; text: string; note: string; short: string }> = {
  idle: { state: 'idle', text: 'Not running', note: '', short: '' },
  starting: { state: 'running', text: 'Starting…', note: '', short: 'starting' },
  running: { state: 'running', text: 'Running', note: 'live output', short: 'running' },
  stopped: { state: 'idle', text: 'Stopped', note: '', short: 'stopped' },
  exited: { state: 'ok', text: 'Ended', note: 'exit 0', short: 'ended' },
  crashed: { state: 'error', text: 'Crashed', note: '', short: 'crashed' },
  restarting: { state: 'warning', text: 'Crashed, restarting', note: '', short: 'restarting' },
  'restart-limit': { state: 'error', text: 'Crashed too often', note: 'not restarted any more', short: 'crashed' },
  error: { state: 'error', text: 'Could not start', note: '', short: 'not started' },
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
  return (state.runningProcesses[snippetId] ??= { status: 'idle', note: '', outputBuffer: '', start: 0, received: 0, outputClosed: false, reveal: false, pid: null });
}

function clearOutput(entry: RunningProcessEntry): void {
  entry.outputBuffer = '';
  entry.start++;
  entry.received = 0;
  entry.outputClosed = false;
}

const drawn = new WeakMap<HTMLElement, { entry: RunningProcessEntry; start: number; received: number }>();

/** Brings an output panel up to date with `entry`: adds just the new text when it can, so reading, scrolling back and selecting in it keep working while more arrives. */
function drawOutput(body: HTMLElement, entry: RunningProcessEntry): void {
  const last = drawn.get(body);
  const continues = last?.entry === entry && last.start === entry.start;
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
  drawn.set(body, { entry, start: entry.start, received: entry.received });
  if (atEnd) body.scrollTop = body.scrollHeight;
}

const panels = new Map<string, HTMLElement>();

/** Fills `body` with the output of this snippet's process, now and as more arrives, until the returned function is called. */
export function attachOutput(snippetId: string, body: HTMLElement): () => void {
  panels.set(snippetId, body);
  drawOutput(body, ensureEntry(snippetId));
  return () => {
    if (panels.get(snippetId) === body) panels.delete(snippetId);
  };
}

const redrawQueue = new Set<string>();

/** Redraws at most once per frame, however many chunks arrive in between. */
function queueRedraw(snippetId: string): void {
  if (redrawQueue.size === 0) {
    requestAnimationFrame(() => {
      const ids = [...redrawQueue];
      redrawQueue.clear();
      ids.forEach((id) => {
        const body = panels.get(id);
        if (!body) return;
        const panel = body.closest<HTMLElement>('.card-output');
        const height = panel?.offsetHeight;
        const inView = isOutputInView(id);
        drawOutput(body, ensureEntry(id));
        // It opened with nothing in it. As it fills, its end — where an error is — must not slip under the edge of the list.
        if (inView && panel && panel.offsetHeight !== height) panel.scrollIntoView({ block: 'nearest' });
      });
    });
  }
  redrawQueue.add(snippetId);
}

function onProcessOutput({ snippetId, chunk }: ProcessOutputEvent): void {
  const entry = ensureEntry(snippetId);
  const first = entry.received === 0;
  entry.outputBuffer = (entry.outputBuffer + chunk).slice(-MAX_BUFFER_CHARS);
  entry.received += chunk.length;
  if (first) bumpSnippetsVersion(); // now there is something to copy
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
  setStatus(snippetId, status, status === 'restarting' ? `attempt ${data.attempt} of ${data.max}` : status === 'crashed' ? `exit code ${data.code}` : '');

  const snippet = state.snippets.find((s) => s.id === snippetId);
  const name = snippet ? snippet.name : snippetId;
  switch (status) {
    case 'crashed':
      // On screen the panel says it already, and the message would lie on top of the reason.
      if (!isOutputOnScreen(snippetId)) showToast(`"${name}" crashed (exit ${data.code})`, 'error');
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

function setStatus(snippetId: string, status: ProcessStatusValue, note = ''): void {
  const entry = ensureEntry(snippetId);
  entry.status = status;
  entry.note = note;
  bumpSnippetsVersion();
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
  const entry = ensureEntry(snippet.id);
  clearOutput(entry);
  entry.reveal = true;
  setStatus(snippet.id, 'starting');
  const res = await window.electronAPI
    .startProcess({ snippetId: snippet.id, command, cwd, shell, env, stdin, ssh, autoRestart })
    .catch((err) => ({ ok: false, error: errorText(err) }));
  if (res.ok) return;
  const live = await liveStatus(snippet.id);
  setStatus(snippet.id, live ?? 'error', live ? '' : res.error);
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
