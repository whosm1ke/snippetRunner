// outputDiff.ts — "Diff vs last run": compares this run's output with the
// previous run's. Both sides come from run history, not one from history and
// one from the live result: history stores a sequence with "--- step 1 ---"
// headings and cuts long output, so comparing the two forms reported those
// headings, and everything after the cut, as changes that never happened.
import { diffLines } from 'diff';

/** How much of a run's stdout history keeps (see the run handlers in main/ipc.ts). A stored text this long may have been cut. */
const STORED_LIMIT = 4000;

export interface DiffLine {
  added: boolean;
  text: string;
}

export interface OutputDiff {
  lines: DiffLine[];
  /** True when at least one side was cut, so only its beginning could be compared. */
  partial: boolean;
}

function linesOf(value: string): string[] {
  const lines = value.split('\n');
  if (lines[lines.length - 1] === '') lines.pop(); // diffLines keeps each part's trailing newline
  return lines;
}

/** Real LCS-based line diff (jsdiff) — only the added/removed lines, in order. */
export function diffStoredOutputs(previous: string, current: string): OutputDiff {
  const partial = previous.length >= STORED_LIMIT || current.length >= STORED_LIMIT;
  const parts = diffLines(previous, current);
  if (partial) {
    // Where a text was cut depends on everything before the cut, so changes
    // at the very end say nothing about the real output.
    while (parts.length && (parts[parts.length - 1].added || parts[parts.length - 1].removed)) parts.pop();
  }
  const lines = parts
    .filter((p) => p.added || p.removed)
    .flatMap((p) => linesOf(p.value).map((text) => ({ added: Boolean(p.added), text })));
  return { lines, partial };
}
