// historyRerun.ts — how to run a history entry again. An entry holds only
// the command text; the shell, folder, environment and SSH host are the
// snippet's. Without them the text used to go to PowerShell on this PC — a
// Python script failed, and an SSH command ran on the wrong machine. So when
// the snippet can't be found this says why, and never guesses.
import type { HistoryEntry, Snippet, Variable } from '@shared/types';
import { PLACEHOLDER_RE } from '../lib/utils';

/** `snippet` with everything filled in; `steps` is null for a single command. */
export type RerunPlan = { ok: true; snippet: Snippet; command: string; steps: string[] | null } | { ok: false; reason: string };

const refuse = (reason: string): RerunPlan => ({ ok: false, reason });

/** Puts a sequence's stored text, its steps joined by line breaks, back into steps. Null if the snippet has changed too much to tell where one ends. */
export function splitSteps(command: string, currentSteps: string[] | null): string[] | null {
  if (!currentSteps || currentSteps.length === 0) return null;
  const lines = command.split('\n');
  const lineCounts = currentSteps.map((s) => s.split('\n').length);
  if (lineCounts.reduce((a, b) => a + b, 0) === lines.length) {
    let at = 0;
    return lineCounts.map((n) => lines.slice(at, (at += n)).join('\n'));
  }
  // Steps were added or removed since. Still unambiguous while each is one line, which is all the editor can make.
  return lineCounts.every((n) => n === 1) ? lines : null;
}

export function planRerun(entry: HistoryEntry, snippets: Snippet[], variables: Variable[]): RerunPlan {
  if (!entry.snippetId) {
    if ((entry.snippetName || '').endsWith('(scheduled group)')) return refuse('This is a run of a whole group. Run it again from the Groups screen.');
    if ((entry.snippetName || '').endsWith('(scheduled pipeline)')) return refuse('This is a run of a whole pipeline. Run it again from the Pipelines screen.');
    return refuse('No snippet belongs to this entry, so its shell and folder are not known. Copy the command to run it yourself.');
  }
  const snippet = snippets.find((s) => s.id === entry.snippetId);
  if (!snippet) return refuse('The snippet was deleted, so its shell and folder are not known any more. Copy the command to run it yourself.');

  const wasSequence = (entry.stdoutPreview || '').startsWith('--- step 1 ---'); // written by main's run-sequence handler and unattendedRun.ts
  const steps = wasSequence ? splitSteps(entry.command, snippet.steps) : null;
  if (wasSequence && !steps) return refuse('The steps of this snippet have changed since. Run it from its card instead.');

  // A {{name}} left in the text is a secret's value kept out of the history
  // file, or a run that was skipped because it had no value at all.
  const missing = new Set<string>();
  const fill = (text: string) =>
    text.replace(PLACEHOLDER_RE, (whole, name: string) => {
      const variable = variables.find((v) => v.name === name);
      if (!variable) missing.add(name);
      return variable ? variable.value : whole;
    });
  const command = fill(entry.command);
  const filledSteps = steps && steps.map(fill);
  // The entry doesn't tell what was typed for these three, only variables can.
  const filled: Snippet = { ...snippet, env: snippet.env && snippet.env.map((e) => ({ ...e, value: fill(e.value) })), cwd: snippet.cwd && fill(snippet.cwd), stdin: snippet.stdin && fill(snippet.stdin) };
  if (missing.size > 0) {
    const names = Array.from(missing, (name) => `{{${name}}}`).join(', ');
    return refuse(`There is no value for ${names}. Run the snippet from its card to fill it in, or save a global variable with that name.`);
  }
  return { ok: true, snippet: filled, command, steps: filledSteps };
}
