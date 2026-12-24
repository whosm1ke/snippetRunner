// shell/process-manager.ts — long-running "background process" snippets:
// dev servers, `docker compose up`, `tail -f`, watchers. Unlike exec.ts's
// runShellCommand (execFile, waits for the process to finish and hands back
// the full stdout/stderr at the end), this spawns a child and keeps it
// alive, streaming output chunks to the renderer as they happen, until the
// user explicitly stops it or the whole app quits. Reuses exec.ts's
// buildInvocation() for the same per-shell argv rules rather than
// re-deriving them here.
//
// Registry is keyed by snippetId, not a separately-minted process id — this
// app's model is "a background snippet has at most one live instance at a
// time" (Start is disabled/becomes Stop once running), which keeps the
// renderer's bookkeeping a plain `snippetId -> status` map instead of an
// extra layer of ids to track. Nothing here is persisted to disk — a
// process's liveness lives only in this module's memory for as long as the
// main process itself is alive; quitting the app stops every one of them
// (see stopAll(), wired into index.ts's quit handlers), and there's no
// "was running before a crash" recovery. That's a deliberate scope
// boundary, not an oversight.
import { spawn, type ChildProcess } from 'node:child_process';
import { layerEnv } from '../env-utils';
import { buildInvocation, NO_SSH_HOST, shellNotFoundMessage, folderProblem, startFolder } from './exec';
import { resolveCandidates } from './find-shell';
import { killTree } from './kill-tree';
import { pushToWindow as send } from '../window-push';
import type { ShellType, SshConfig, ProcessStatusValue, ProcessSnapshot, OkResult } from '@shared/types';

const MAX_AUTO_RESTARTS = 5;
const AUTO_RESTART_DELAY_MS = 2000;
// A process that's stayed up this long "earned back" its restart budget —
// otherwise one flaky process that crashes once a week would eventually
// permanently exhaust MAX_AUTO_RESTARTS and never be retried again.
const HEALTHY_RESET_MS = 60_000;

interface ProcessRecord {
  snippetId: string;
  child: ChildProcess | null;
  pid: number | null;
  status: ProcessStatusValue;
  manualStop: boolean;
  /** A Restart is between killing the old process and starting the new one. */
  restartInProgress: boolean;
  /** Stop was pressed: whatever else is in progress must not start it again. */
  stopRequested: boolean;
  restartCount: number;
  restartTimer: ReturnType<typeof setTimeout> | null;
  healthyTimer: ReturnType<typeof setTimeout> | null;
  startedAt: number | null;
  options: {
    command: string;
    cwd?: string | null;
    shellType: ShellType;
    env: Record<string, string> | null;
    autoRestart: boolean;
    stdin: string | null;
    ssh: SshConfig | null;
  };
}

const processes = new Map<string, ProcessRecord>();

function clearTimers(record: ProcessRecord): void {
  if (record.restartTimer) {
    clearTimeout(record.restartTimer);
    record.restartTimer = null;
  }
  if (record.healthyTimer) {
    clearTimeout(record.healthyTimer);
    record.healthyTimer = null;
  }
}

/** The process could not be started. Clears `child`, or the record would count as running and block every later Start. */
function reportStartFailure(record: ProcessRecord, message: string): void {
  record.child = null;
  record.pid = null;
  record.status = 'error';
  send('process-status', { snippetId: record.snippetId, status: 'error', message });
}

function spawnChild(record: ProcessRecord): void {
  const { command, cwd, shellType, env, stdin, ssh } = record.options;
  const remote = shellType === 'ssh';
  const problem = remote ? (ssh?.host ? null : NO_SSH_HOST) : folderProblem(startFolder(cwd));
  if (problem) {
    reportStartFailure(record, problem);
    return;
  }
  const { args, verbatim, env: shellEnv, candidates: names } = buildInvocation(command, shellType, ssh, cwd || null);
  const candidates = resolveCandidates(shellType, names);
  const snippetId = record.snippetId;

  let i = 0;
  const tryNext = (): void => {
    if (i >= candidates.length) {
      reportStartFailure(record, shellNotFoundMessage(shellType, names));
      return;
    }
    const file = candidates[i++];
    let child: ChildProcess;
    try {
      child = spawn(file, args, {
        cwd: remote ? undefined : startFolder(cwd),
        env: layerEnv({ ...process.env, ...shellEnv }, env),
        windowsHide: true,
        windowsVerbatimArguments: verbatim,
      });
    } catch (err) {
      reportStartFailure(record, String((err as Error).message || err));
      return;
    }
    record.child = child;

    let startedOk = false;
    child.on('spawn', () => {
      startedOk = true;
      record.status = 'running';
      record.pid = child.pid ?? null;
      record.startedAt = Date.now();
      send('process-status', { snippetId, status: 'running', pid: child.pid });
      record.healthyTimer = setTimeout(() => {
        record.restartCount = 0;
      }, HEALTHY_RESET_MS);
    });
    for (const stream of ['stdout', 'stderr'] as const) {
      // Decoded by the stream, not chunk by chunk: a chunk can end in the
      // middle of a character (every Cyrillic letter is two bytes).
      child[stream]?.setEncoding('utf8');
      child[stream]?.on('data', (chunk: string) => send('process-output', { snippetId, stream, chunk }));
    }
    child.stdin?.on('error', () => {}); // it may exit without reading its input
    // Left open when the snippet has no input of its own: some dev servers
    // and watchers take a closed stdin as the sign to exit.
    if (stdin) child.stdin?.end(stdin);
    child.on('error', (err) => {
      if (record.child !== child) return; // stale — see the 'exit' handler's own comment just below
      if (!startedOk && (err as NodeJS.ErrnoException).code === 'ENOENT') {
        tryNext(); // or says what was tried, if this was the last one
        return;
      }
      reportStartFailure(record, String((err as Error).message || err));
    });
    child.on('exit', (code, signal) => {
      // restartProcess() kills the old child via taskkill and immediately
      // spawns a new one once that command's own process exits — it does
      // NOT wait for *this* old child's own 'exit' event, which Node can
      // still deliver a moment later. By then `record.child` already points
      // at the new child spawnChild() just created; without this guard,
      // this now-stale event would null out record.child/pid out from under
      // the new (genuinely still-running) process — Stop would then find
      // nothing to kill (leaking it), and this handler's own exit-code
      // logic would report the *old* process's death as this record's
      // current status (a bogus "crashed", sometimes even kicking off an
      // auto-restart for a process that was never actually meant to stop).
      if (record.child !== child) return;
      record.child = null;
      record.pid = null;
      clearTimers(record);
      const manualStop = record.manualStop;
      record.status = manualStop ? 'stopped' : code === 0 ? 'exited' : 'crashed';
      send('process-status', { snippetId, status: record.status, code, signal });

      if (!manualStop && record.status === 'crashed' && record.options.autoRestart) {
        if (record.restartCount < MAX_AUTO_RESTARTS) {
          record.restartCount += 1;
          record.status = 'restarting';
          send('process-status', { snippetId, status: 'restarting', attempt: record.restartCount, max: MAX_AUTO_RESTARTS });
          record.restartTimer = setTimeout(() => {
            record.restartTimer = null;
            if (processes.get(snippetId) === record && !record.manualStop) spawnChild(record);
          }, AUTO_RESTART_DELAY_MS);
        } else {
          record.status = 'restart-limit';
          send('process-status', {
            snippetId,
            status: 'restart-limit',
            message: `Gave up after ${MAX_AUTO_RESTARTS} automatic restarts.`,
          });
        }
      }
    });
  };
  tryNext();
}

export interface StartProcessOptions {
  snippetId: string;
  command: string;
  cwd?: string | null;
  shellType: ShellType;
  env: Record<string, string> | null;
  autoRestart?: boolean;
  stdin?: string | null;
  ssh?: SshConfig | null;
}

/**
 * Starts a background process for `snippetId`. Refuses if one's already
 * live for this snippet — the renderer shouldn't offer Start while Stop is
 * showing, but this is the backstop against a stray double-click race.
 */
export function startProcess({ snippetId, command, cwd, shellType, env, autoRestart, stdin, ssh }: StartProcessOptions): OkResult {
  const existing = processes.get(snippetId);
  if (existing && existing.child) return { ok: false, error: 'Already running.' };

  const record: ProcessRecord = {
    snippetId,
    child: null,
    pid: null,
    status: 'starting',
    manualStop: false,
    restartInProgress: false,
    stopRequested: false,
    restartCount: 0,
    restartTimer: null,
    healthyTimer: null,
    startedAt: null,
    options: { command, cwd, shellType, env: env ?? null, autoRestart: Boolean(autoRestart), stdin: stdin || null, ssh: ssh ?? null },
  };
  processes.set(snippetId, record);
  send('process-status', { snippetId, status: 'starting' });
  spawnChild(record);
  return { ok: true };
}

export async function stopProcess(snippetId: string): Promise<OkResult> {
  const record = processes.get(snippetId);
  if (!record) return { ok: false, error: 'Not running.' };
  const waitingToRestart = record.restartTimer !== null;
  record.stopRequested = true;
  record.manualStop = true;
  clearTimers(record);
  if (record.child?.pid) await killTree(record.child.pid);
  // Only this record: the user may have pressed Start again meanwhile.
  if (processes.get(snippetId) === record) processes.delete(snippetId);
  // A live process reports its own end. Between a crash and the automatic
  // restart there is none, and without this the card would say "restarting"
  // for good.
  if (waitingToRestart) send('process-status', { snippetId, status: 'stopped' });
  return { ok: true };
}

/** Kills the current instance (if any) and starts a fresh one with the same options, resetting the auto-restart budget. */
export async function restartProcess(snippetId: string): Promise<OkResult> {
  const record = processes.get(snippetId);
  if (!record || record.stopRequested) return { ok: false, error: 'Not running — use Start.' };
  // A double-click: two restarts at once would each start a process, and the
  // record can only hold one — the other would run on with no way to stop it.
  if (record.restartInProgress) return { ok: true };
  record.restartInProgress = true;
  clearTimers(record);
  record.manualStop = true; // suppresses the exiting child's own auto-restart race
  if (record.child?.pid) await killTree(record.child.pid);
  record.restartInProgress = false;
  if (record.stopRequested) return { ok: true };
  record.manualStop = false;
  record.restartCount = 0;
  record.status = 'starting';
  send('process-status', { snippetId, status: 'starting' });
  spawnChild(record);
  return { ok: true };
}

/** Snapshot of every live/starting process — used by the renderer at boot (or after a renderer crash/reload) to reconcile UI state with what's actually still running in this main process. */
export function listProcesses(): ProcessSnapshot[] {
  return Array.from(processes.values())
    .filter((r) => r.status !== 'stopped')
    .map((r) => ({ snippetId: r.snippetId, status: r.status, pid: r.pid }));
}

/** Stops every live process — called on app quit (see index.ts) so nothing is orphaned when the app actually exits (as opposed to just being hidden, which leaves them running on purpose). */
export function stopAll(): Promise<OkResult[]> {
  return Promise.all(Array.from(processes.keys()).map((id) => stopProcess(id)));
}
