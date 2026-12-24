// runRecord.ts — what one run of a snippet produced, as plain data: which
// sections ran (the snippet itself, plus anything chained before/after it),
// their output, and the status line. Building it is pure; runEngine.ts
// fills it in as the run goes and Card/RunOutput.tsx draws it.
import type { Snippet, RunResult, SequenceResult, DebugInfo } from '@shared/types';
import type { OutputDiff } from './outputDiff';
import { formatDuration } from '@shared/duration';
import { trimOutput } from './utils';

export type RunStatus = 'running' | 'ok' | 'error' | 'skipped';
export type ChainRole = 'before' | 'after';

export type OutputBlock =
  | { kind: 'stdout' | 'stderr' | 'plain' | 'debug'; text: string }
  /** `code` is null for a step that was not run because an earlier one failed. */
  | { kind: 'step'; number: number; command: string; code: number | null; stdout: string; stderr: string };

export interface RunSection {
  role: ChainRole | null;
  name: string;
  status: RunStatus;
  blocks: OutputBlock[];
}

/** How a run ended, in the three places that say it. */
export interface Verdict {
  status: RunStatus;
  /** One or two words: "Done", "Failed". */
  text: string;
  /** The rest of the sentence: "exit code 1 · 0.76 s". */
  note: string;
  /** For the end of the snippet's row in the list: "0.76 s", "exit 1". */
  short: string;
}

export interface RunRecord extends Verdict {
  running: boolean;
  /** True when the run involves a before/after chain — sections then get their own headings. Decided once, up front, so the panel doesn't change layout midway. */
  sectioned: boolean;
  sections: RunSection[];
  /** What "Copy output" copies. */
  copyText: string;
  diff: (OutputDiff & { open: boolean }) | null;
  /** It failed in the home folder, only because nobody chose one for it: the likeliest reason, so the output offers to choose. */
  offerFolder: boolean;
  /** The user closed the output panel. */
  closed: boolean;
  /** The next time the output is drawn it scrolls into view — when the run starts, and again with the result if it is still in view then. */
  reveal: boolean;
}

export function newRunRecord(snippet: Snippet): RunRecord {
  return {
    running: true, status: 'running', text: 'Running…', note: '', short: 'running', sectioned: Boolean(snippet.runBefore || snippet.runAfterThis),
    sections: [], copyText: '', diff: null, offerFolder: false, closed: false, reveal: true,
  };
}

const NO_OUTPUT = '(no output)';

export function commandBlocks(result: RunResult): OutputBlock[] {
  const stdout = trimOutput(result.stdout);
  const stderr = trimOutput(result.stderr);
  const blocks: OutputBlock[] = [];
  if (stdout) blocks.push({ kind: 'stdout', text: stdout });
  if (stderr) blocks.push({ kind: 'stderr', text: stderr });
  return blocks.length ? blocks : [{ kind: 'plain', text: NO_OUTPUT }];
}

/** `steps` as they are written in the snippet: the ones that ran have their {{placeholders}} filled in, secrets included. */
export function sequenceBlocks(result: SequenceResult, steps: string[]): OutputBlock[] {
  return steps.map((command, i) => {
    const ran = result.steps[i];
    return { kind: 'step', number: i + 1, command, code: ran ? ran.code : null, stdout: trimOutput(ran?.stdout), stderr: trimOutput(ran?.stderr) };
  });
}

export function debugBlock(info: DebugInfo): OutputBlock {
  return { kind: 'debug', text: `Developer mode: ${info.file} ${(info.args || []).map((a) => JSON.stringify(a)).join(' ')}` };
}

export interface AssertionResult {
  pass: boolean;
  reasons: string[];
}

export function checkExpectation(snippet: Pick<Snippet, 'expect'>, result: { code: number; stdout?: string; stderr?: string }): AssertionResult | null {
  if (!snippet.expect) return null;
  const { exitCode, outputContains } = snippet.expect;
  const reasons: string[] = [];
  if (exitCode !== null && result.code !== exitCode) reasons.push(`exit ${result.code} instead of ${exitCode}`);
  if (outputContains) {
    const haystack = `${result.stdout || ''}\n${result.stderr || ''}`;
    if (!haystack.includes(outputContains)) reasons.push(`${reasons.length ? '' : `exit ${result.code}, but `}the output does not contain “${outputContains}”`);
  }
  return { pass: reasons.length === 0, reasons };
}

const STOPPED: Record<NonNullable<RunResult['stopReason']>, Omit<Verdict, 'status'>> = {
  'time-limit': { text: 'Stopped after 10 minutes', note: 'one-time runs have a time limit', short: 'stopped' },
  'output-limit': { text: 'Stopped after 5 MB of output', note: 'one-time runs have an output limit', short: 'stopped' },
  'not-elevated': { text: 'Not run', note: 'Windows did not give it administrator rights', short: 'not run' },
};

interface Finished {
  code: number;
  durationMs: number;
  expect: Snippet['expect'];
  assertion: AssertionResult | null;
  stopReason?: RunResult['stopReason'];
  /** Present for a multi-step snippet: the exit code of each step, null for one that was not run. */
  steps?: (number | null)[];
  /** Where it ran on this computer. Said after a failure: a command that is right in one folder fails in another. */
  folder?: string;
}

/** What to say once the run is over. An exit code of 0 is not a success when the snippet itself says what success looks like and this wasn't it — and any other code is not a failure when that is the one it expects. */
export function verdict({ code, durationMs, expect, assertion, stopReason, steps, folder }: Finished): Verdict {
  const time = formatDuration(durationMs);
  const where = folder ? ` · in ${folder}` : '';
  if (stopReason) return { status: 'error', ...STOPPED[stopReason] };
  // An expectation about the output alone doesn't excuse a failing exit code.
  const judged = assertion && (code === 0 || expect?.exitCode != null) ? assertion : null;
  if (judged?.pass) {
    const met = [expect?.exitCode != null && `exit ${code}`, expect?.outputContains && `output contains “${expect.outputContains}”`].filter(Boolean).join(' and ');
    return { status: 'ok', text: 'Done', note: `${met}, as expected · ${time}`, short: time };
  }
  if (judged) return { status: 'error', text: 'Expectation failed', note: judged.reasons.join('; '), short: 'not as expected' };
  if (steps) {
    const failed = steps.findIndex((c) => c !== null && c !== 0);
    const notRun = steps.filter((c) => c === null).length;
    if (failed < 0) return { status: 'ok', text: 'Done', note: `${steps.length} step${steps.length === 1 ? '' : 's'} · ${time}`, short: time };
    const rest = notRun === 0 ? 'the other steps ran' : notRun === 1 ? 'the last step was not run' : `the last ${notRun} steps were not run`;
    return { status: 'error', text: `Failed at step ${failed + 1}`, note: (failed === steps.length - 1 ? `exit code ${steps[failed]} · ${time}` : rest) + where, short: `step ${failed + 1} failed` };
  }
  if (code !== 0) return { status: 'error', text: 'Failed', note: `exit code ${code} · ${time}${where}`, short: `exit ${code}` };
  return { status: 'ok', text: 'Done', note: `exit 0 · ${time}`, short: time };
}

/** stdout and stderr as one text: a failing command often prints both, and the reason is in stderr. */
export function joinedOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter(Boolean).join('\n');
}

function blockText(block: OutputBlock): string | null {
  switch (block.kind) {
    case 'stdout':
    case 'stderr':
      return block.text;
    case 'step':
      return block.code === null ? null : `Step ${block.number}: ${joinedOutput(block.stdout, block.stderr) || NO_OUTPUT}`;
    default:
      return null; // our own remarks, not output
  }
}

/** The text for "Copy output": exactly what the command printed. Names are added only when several snippets ran, to tell their outputs apart. */
export function copyTextOf(record: Pick<RunRecord, 'sectioned' | 'sections'>): string {
  return record.sections
    .map((section) => {
      const texts = section.blocks.map(blockText).filter((t): t is string => t !== null);
      const hasSteps = section.blocks.some((b) => b.kind === 'step');
      const text = texts.join(hasSteps ? '\n\n' : '\n');
      return record.sectioned && text ? `${section.role ? `[${section.role}] ` : ''}${section.name}:\n${text}` : text;
    })
    .filter(Boolean)
    .join('\n\n');
}
