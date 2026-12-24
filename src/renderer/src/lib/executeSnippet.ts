// executeSnippet.ts — hands one snippet, exactly as it is, to the main
// process and waits for the result. The only place that turns a snippet into
// a run request: the card, the command palette, a batch, a group and a
// pipeline step each used to build their own, and each forgot something
// different (SSH settings, stdin, "stop on failed step", Administrator).
// No DOM, no stores; placeholders must already be filled in.
import type { Snippet, RunResult, SequenceResult } from '@shared/types';
import { errorText } from './errors';

export type ExecResult = { isSequence: true; stepCount: number; raw: SequenceResult } | { isSequence: false; raw: RunResult };

/** Never rejects: a request that could not even be made comes back as a failed run that says why. `startedBy`: "in group Morning", for the history. Callers show live rows and spinners, and an exception between "running" and "done" would leave those spinning forever. */
export async function executeSnippet(snippet: Snippet, { debug = false, startedBy }: { debug?: boolean; startedBy?: string } = {}): Promise<ExecResult> {
  const common = {
    snippetId: snippet.id,
    snippetName: startedBy ? `${snippet.name} (${startedBy})` : snippet.name, // as main writes "Backup (scheduled)"; historyRows.ts reads it back
    cwd: snippet.cwd,
    shell: snippet.shell,
    elevated: snippet.elevated,
    env: snippet.env,
    ssh: snippet.ssh,
  };
  try {
    if (snippet.steps && snippet.steps.length) {
      const raw = await window.electronAPI.runSequence({ ...common, steps: snippet.steps, stopOnError: Boolean(snippet.stopOnStepError) });
      return { isSequence: true, stepCount: snippet.steps.length, raw };
    }
    return { isSequence: false, raw: await window.electronAPI.runCommand({ ...common, command: snippet.command, stdin: snippet.stdin, debug }) };
  } catch (err) {
    console.error('Run request failed:', err);
    return { isSequence: false, raw: { code: 1, stdout: '', stderr: `Could not run this snippet: ${errorText(err)}` } };
  }
}

/** One result for a whole run, single command or sequence — what expectations, captures and pipeline conditions look at. */
export function overallResult(exec: ExecResult): { code: number; stdout: string; stderr: string; folder?: string } {
  if (!exec.isSequence) return exec.raw;
  return {
    code: exec.raw.overallCode,
    folder: exec.raw.steps[0]?.folder,
    stdout: exec.raw.steps.map((s) => s.stdout).join('\n'),
    stderr: exec.raw.steps.map((s) => s.stderr).filter(Boolean).join('\n'),
  };
}
