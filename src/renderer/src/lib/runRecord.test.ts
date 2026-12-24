import { describe, expect, it } from 'vitest';
import { formatDuration } from '@shared/duration';
import { checkExpectation, commandBlocks, copyTextOf, sequenceBlocks, verdict, type RunSection } from './runRecord';

const section = (o: Partial<RunSection>): RunSection => ({ role: null, name: 'Generate password', status: 'ok', blocks: [], ...o });

describe('run output', () => {
  it('shows stdout and stderr of a command', () => {
    expect(commandBlocks({ code: 1, stdout: 'hello\r\n', stderr: 'boom\r\n' })).toEqual([{ kind: 'stdout', text: 'hello' }, { kind: 'stderr', text: 'boom' }]);
    expect(commandBlocks({ code: 0, stdout: '\r\n', stderr: '' })).toEqual([{ kind: 'plain', text: '(no output)' }]);
  });
  it("keeps a failing step's error next to what it printed, and lists the steps that were not run", () => {
    const blocks = sequenceBlocks({ overallCode: 1, steps: [{ command: 'x', code: 3, stdout: 'hello', stderr: 'boom' }] }, ['x', 'y']);
    expect(blocks).toEqual([
      { kind: 'step', number: 1, command: 'x', code: 3, stdout: 'hello', stderr: 'boom' },
      { kind: 'step', number: 2, command: 'y', code: null, stdout: '', stderr: '' },
    ]);
  });
  it('shows a step as written, not with its secrets filled in', () => {
    const [step] = sequenceBlocks({ overallCode: 0, steps: [{ command: 'login hunter2', code: 0, stdout: '', stderr: '' }] }, ['login {{password}}']);
    expect(step).toMatchObject({ command: 'login {{password}}' });
  });
});

describe('copyTextOf', () => {
  it('is exactly the output for a single snippet', () => {
    expect(copyTextOf({ sectioned: false, sections: [section({ blocks: [{ kind: 'stdout', text: 'Xy7' }, { kind: 'debug', text: 'Developer mode: …' }] })] })).toBe('Xy7');
  });
  it('includes stderr', () => {
    expect(copyTextOf({ sectioned: false, sections: [section({ blocks: commandBlocks({ code: 1, stdout: 'a', stderr: 'b' }) })] })).toBe('a\nb');
  });
  it('is empty when there was no output', () => {
    expect(copyTextOf({ sectioned: false, sections: [section({ blocks: commandBlocks({ code: 0, stdout: '', stderr: '' }) })] })).toBe('');
  });
  it('names the snippets of a chain', () => {
    const sections = [section({ role: 'before', name: 'Login', blocks: [{ kind: 'stdout', text: 'ok' }] }), section({ name: 'Deploy', blocks: [{ kind: 'stdout', text: 'done' }] })];
    expect(copyTextOf({ sectioned: true, sections })).toBe('[before] Login:\nok\n\nDeploy:\ndone');
  });
  it('leaves out the steps that were not run', () => {
    const blocks = sequenceBlocks({ overallCode: 1, steps: [{ command: 'x', code: 1, stdout: 'a', stderr: '' }] }, ['x', 'y']);
    expect(copyTextOf({ sectioned: false, sections: [section({ blocks })] })).toBe('Step 1: a');
  });
});

describe('formatDuration', () => {
  it.each([[293, '0.29 s'], [9990, '9.99 s'], [12_340, '12.3 s'], [59_940, '59.9 s'], [59_990, '1 min 0 s'], [185_000, '3 min 5 s']])('%i ms is %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('verdict', () => {
  type Expect = { exitCode: number | null; outputContains: string | null } | null;
  const of = (code: number, expected: Expect = null, stdout = '', more: Partial<Parameters<typeof verdict>[0]> = {}) =>
    verdict({ code, durationMs: 290, expect: expected, assertion: checkExpectation({ expect: expected }, { code, stdout }), ...more });

  it('says how an ordinary run ended', () => {
    expect(of(0)).toEqual({ status: 'ok', text: 'Done', note: 'exit 0 · 0.29 s', short: '0.29 s' });
    expect(of(3)).toEqual({ status: 'error', text: 'Failed', note: 'exit code 3 · 0.29 s', short: 'exit 3' });
  });
  it('does not call a run successful when its expectation failed', () => {
    expect(of(0, { exitCode: null, outputContains: 'UP' }, 'DOWN')).toEqual({ status: 'error', text: 'Expectation failed', note: 'exit 0, but the output does not contain “UP”', short: 'not as expected' });
    expect(of(0, { exitCode: 1, outputContains: null })).toMatchObject({ status: 'error', note: 'exit 0 instead of 1' });
  });
  it('accepts the exit code the snippet expects', () => {
    expect(of(1, { exitCode: 1, outputContains: null })).toMatchObject({ status: 'ok', note: 'exit 1, as expected · 0.29 s' });
  });
  it('does not let an expectation about the output alone excuse a failing exit code', () => {
    expect(of(3, { exitCode: null, outputContains: 'ok' }, 'ok')).toMatchObject({ status: 'error', text: 'Failed', short: 'exit 3' });
  });
  it('names the step that failed', () => {
    expect(of(1, null, '', { steps: [0, 1, null, null] })).toMatchObject({ status: 'error', text: 'Failed at step 2', note: 'the last 2 steps were not run' });
    expect(of(1, null, '', { steps: [0, 5] })).toMatchObject({ text: 'Failed at step 2', note: 'exit code 5 · 0.29 s' });
    expect(of(1, null, '', { steps: [1, 0] })).toMatchObject({ text: 'Failed at step 1', note: 'the other steps ran' });
    expect(of(0, null, '', { steps: [0, 0, 0] })).toMatchObject({ status: 'ok', note: '3 steps · 0.29 s' });
  });
  it('says after a failure where it ran', () => {
    expect(of(128, null, '', { folder: 'C:\\Users\\me' }).note).toBe('exit code 128 · 0.29 s · in C:\\Users\\me');
    expect(of(1, null, '', { steps: [1, null], folder: 'C:\\site' }).note).toBe('the last step was not run · in C:\\site');
    expect(of(0, null, '', { folder: 'C:\\Users\\me' }).note).toBe('exit 0 · 0.29 s');
  });
  it('tells a run the app stopped from one that failed', () => {
    expect(of(1, null, '', { stopReason: 'time-limit' })).toMatchObject({ status: 'error', text: 'Stopped after 10 minutes' });
    expect(of(1, null, '', { stopReason: 'not-elevated' })).toMatchObject({ text: 'Not run' });
  });
});
