// runRecord.ts — what one run of a snippet produced, as plain data: which
// sections ran (the snippet itself, plus anything chained before/after it),
// their output, and the status line. Building it is pure; runEngine.ts
// fills it in as the run goes and runView.ts draws it into whichever card is
// on screen at the moment.
import type { Snippet, RunResult, SequenceResult, DebugInfo } from '@shared/types';
import type { OutputDiff } from './outputDiff';
import { trimOutput } from './utils';

export type RunStatus = 'running' | 'ok' | 'error';
export type ChainRole = 'before' | 'after';

export type OutputBlock =
  | { kind: 'stdout' | 'stderr' | 'plain' | 'debug' | 'steps-skipped'; text: string }
  | { kind: 'step'; number: number; code: number; stdout: string; stderr: string }
  | { kind: 'assertion'; pass: boolean; text: string };

export interface RunSection {
  role: ChainRole | null;
  name: string;
  icon: string;
  status: RunStatus;
  blocks: OutputBlock[];
}

export interface RunRecord {
  running: boolean;
  status: RunStatus;
  statusText: string;
  /** True when the run involves a before/after chain — sections then get their own headings. Decided once, up front, so the panel doesn't change layout midway. */
  sectioned: boolean;
  sections: RunSection[];
  /** What "Copy output" copies. */
  copyText: string;
  diff: (OutputDiff & { open: boolean }) | null;
  /** The user closed the output panel. */
  closed: boolean;
  /** Bumped on every change, so runView.ts redraws a card's output only when it has to (redrawing drops the scroll position and any selected text). */
  version: number;
}

export function newRunRecord(snippet: Snippet): RunRecord {
  return {
    running: true, status: 'running', statusText: 'Running…', sectioned: Boolean(snippet.runBefore || snippet.runAfterThis),
    sections: [], copyText: '', diff: null, closed: false, version: 0,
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

export function sequenceBlocks(result: SequenceResult, stepCount: number): OutputBlock[] {
  const blocks: OutputBlock[] = result.steps.map((step, i) => ({ kind: 'step', number: i + 1, code: step.code, stdout: trimOutput(step.stdout), stderr: trimOutput(step.stderr) }));
  const notRun = stepCount - result.steps.length;
  if (notRun > 0) {
    blocks.push({ kind: 'steps-skipped', text: `Stopped after step ${result.steps.length} failed — ${notRun} step(s) not run (Stop on step failure is on for this snippet).` });
  }
  return blocks;
}

export function debugBlock(info: DebugInfo): OutputBlock {
  return { kind: 'debug', text: `→ ${info.file} ${(info.args || []).map((a) => JSON.stringify(a)).join(' ')}` };
}

export interface AssertionResult {
  pass: boolean;
  reasons: string[];
}

export function checkExpectation(snippet: Pick<Snippet, 'expect'>, result: { code: number; stdout?: string; stderr?: string }): AssertionResult | null {
  if (!snippet.expect) return null;
  const { exitCode, outputContains } = snippet.expect;
  const reasons: string[] = [];
  if (exitCode !== null && result.code !== exitCode) reasons.push(`exit code ${result.code} ≠ expected ${exitCode}`);
  if (outputContains) {
    const haystack = `${result.stdout || ''}\n${result.stderr || ''}`;
    if (!haystack.includes(outputContains)) reasons.push(`output does not contain "${outputContains}"`);
  }
  return { pass: reasons.length === 0, reasons };
}

export function assertionBlock(assertion: AssertionResult): OutputBlock {
  return { kind: 'assertion', pass: assertion.pass, text: assertion.pass ? 'Expectation met' : `Expectation failed — ${assertion.reasons.join('; ')}` };
}

/** The status line once the run is over. An exit code of 0 is not a success when the snippet itself says what success looks like and this wasn't it. */
export function finalStatus({ code, isSequence, assertion }: { code: number; isSequence: boolean; assertion: AssertionResult | null }): { status: RunStatus; text: string } {
  if (code !== 0) return { status: 'error', text: isSequence ? 'One or more steps failed' : `Exit code ${code}` };
  if (assertion && !assertion.pass) return { status: 'error', text: 'Expectation failed' };
  return { status: 'ok', text: isSequence ? 'All steps succeeded' : 'Success' };
}

/** stdout and stderr as one text: a failing command often prints both, and the reason is in stderr. */
export function joinedOutput(stdout: string, stderr: string): string {
  return [stdout, stderr].filter(Boolean).join('\n');
}

function blockText(block: OutputBlock): string | null {
  switch (block.kind) {
    case 'stdout':
    case 'stderr':
    case 'steps-skipped':
      return block.text;
    case 'step':
      return `Step ${block.number}: ${joinedOutput(block.stdout, block.stderr) || NO_OUTPUT}`;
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
