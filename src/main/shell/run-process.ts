// shell/run-process.ts — runs one program to the end and hands back all of
// its output: the part of a one-shot run that is the same for every shell.
// Owns the two limits such a run has (time and output size). Reaching one
// stops the whole process tree and says so in stderr — a run that was cut
// short must never look like one that finished.
import { execFile, type ChildProcess } from 'node:child_process';
import { killTree } from './kill-tree';
import type { RunResult } from '@shared/types';

export const TIME_LIMIT_MS = 10 * 60 * 1000;
export const OUTPUT_LIMIT = 5 * 1024 * 1024; // per stream
// How long to wait for the output pipes to close after a kill. A process
// that can't be killed from here (an elevated one) would keep them open.
const KILL_GRACE_MS = 3000;

export interface ProcessOptions {
  cwd?: string;
  env: NodeJS.ProcessEnv;
  stdin?: string | null;
  /** Pass `args` to Windows as they are — for cmd.exe, which doesn't understand the usual \" escaping. */
  verbatim?: boolean;
  timeLimitMs?: number;
}

export interface ProcessResult {
  stdout: string;
  stderr: string;
  code: number;
  /** There is no such program — the caller may try the next candidate. */
  notFound?: boolean;
  stopReason?: RunResult['stopReason'];
}

const active = new Set<ChildProcess>();

/** Ends every one-shot run still in progress — on app quit, so nothing keeps running with no one left to enforce its limits. */
export function stopAllRuns(): Promise<void[]> {
  return Promise.all(Array.from(active, (child) => (child.pid ? killTree(child.pid) : undefined)));
}

function describeLimit(ms: number): string {
  const minutes = Math.round(ms / 60000);
  return minutes >= 1 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${Math.round(ms / 1000)} seconds`;
}

export function runProcess(file: string, args: string[], options: ProcessOptions): Promise<ProcessResult> {
  const { cwd, env, stdin = null, verbatim = false, timeLimitMs = TIME_LIMIT_MS } = options;

  return new Promise((resolve) => {
    let stopNote = '';
    let stopReason: RunResult['stopReason'];
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Our own copy of the output, for the one case execFile never calls back.
    const seen = { stdout: '', stderr: '' };

    const finish = (result: ProcessResult): void => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      if (child) active.delete(child);
      resolve(
        stopNote
          ? {
              stdout: result.stdout.slice(0, OUTPUT_LIMIT),
              stderr: [result.stderr.slice(0, OUTPUT_LIMIT).trimEnd(), stopNote].filter(Boolean).join('\n'),
              code: result.code || 1,
              stopReason,
            }
          : result
      );
    };

    const stop = (reason: RunResult['stopReason'], note: string): void => {
      if (stopNote || done || !child) return;
      stopNote = note;
      stopReason = reason;
      if (child.pid) void killTree(child.pid);
      setTimeout(() => finish({ ...seen, code: 1 }), KILL_GRACE_MS);
    };

    let child: ChildProcess | null = null;
    try {
      child = execFile(
        file,
        args,
        // No timeout/maxBuffer here: execFile would kill only the direct child.
        { encoding: 'utf8', windowsHide: true, maxBuffer: Infinity, cwd, env, windowsVerbatimArguments: verbatim },
        (error, stdout, stderr) => {
          const errorCode = (error as { code?: unknown } | null)?.code;
          if (errorCode === 'ENOENT') {
            finish({ stdout: '', stderr: '', code: 127, notFound: true });
          } else {
            // A string code means it never started, so there is no output to
            // explain it. An ordinary non-zero exit explains itself (or
            // doesn't) — execFile's own "Command failed: <whole command
            // line>" is noise, and would show our internal wrapper.
            const neverStarted = typeof errorCode === 'string' && !stderr;
            finish({
              stdout: stdout || '',
              stderr: neverStarted ? (error as Error).message : stderr || '',
              code: !error ? 0 : typeof errorCode === 'number' ? errorCode : 1,
            });
          }
        }
      );
    } catch (err) {
      finish({ stdout: '', stderr: String((err as Error).message || err), code: 1 });
      return;
    }
    active.add(child);
    timer = setTimeout(() => stop('time-limit', `Stopped after ${describeLimit(timeLimitMs)}: a normal run can't take longer. If this command is meant to keep running, turn on "Run in the background" in the snippet's editor.`), timeLimitMs);

    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream]?.on('data', (chunk: string) => {
        if (seen[stream].length <= OUTPUT_LIMIT) seen[stream] += chunk;
        if (seen[stream].length > OUTPUT_LIMIT) stop('output-limit', 'Output was cut at 5 MB, and the command was stopped.');
      });
    }

    // Always close stdin (writing content first, if any) so a command that
    // waits on input never hangs the run. A program that exits without
    // reading it all breaks the pipe, which is not an error of the run.
    child.stdin?.on('error', () => {});
    if (stdin) child.stdin?.write(stdin);
    child.stdin?.end();
  });
}
