import { describe, expect, it } from 'vitest';
import { checkExpectation, commandBlocks, copyTextOf, finalStatus, sequenceBlocks, type RunSection } from './runRecord';

const section = (o: Partial<RunSection>): RunSection => ({ role: null, name: 'Generate password', icon: '', status: 'ok', blocks: [], ...o });

describe('run output', () => {
  it('shows stdout and stderr of a command', () => {
    expect(commandBlocks({ code: 1, stdout: 'hello\r\n', stderr: 'boom\r\n' })).toEqual([{ kind: 'stdout', text: 'hello' }, { kind: 'stderr', text: 'boom' }]);
    expect(commandBlocks({ code: 0, stdout: '\r\n', stderr: '' })).toEqual([{ kind: 'plain', text: '(no output)' }]);
  });
  it("keeps a failing step's error next to what it printed", () => {
    const blocks = sequenceBlocks({ overallCode: 1, steps: [{ command: 'x', code: 3, stdout: 'hello', stderr: 'boom' }] }, 3);
    expect(blocks[0]).toEqual({ kind: 'step', number: 1, code: 3, stdout: 'hello', stderr: 'boom' });
    expect(blocks[1]).toMatchObject({ kind: 'steps-skipped', text: expect.stringContaining('2 step(s) not run') });
  });
});

describe('copyTextOf', () => {
  it('is exactly the output for a single snippet', () => {
    expect(copyTextOf({ sectioned: false, sections: [section({ blocks: [{ kind: 'stdout', text: 'Xy7' }, { kind: 'assertion', pass: true, text: 'Expectation met' }] })] })).toBe('Xy7');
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
});

describe('finalStatus', () => {
  const expectOk = { expect: { exitCode: null, outputContains: 'ok' } };
  it('does not call a run successful when its expectation failed', () => {
    const assertion = checkExpectation(expectOk, { code: 0, stdout: 'nope' });
    expect(finalStatus({ code: 0, isSequence: false, assertion })).toEqual({ status: 'error', text: 'Expectation failed' });
  });
  it('keeps the exit code when that is what failed', () => {
    expect(finalStatus({ code: 3, isSequence: false, assertion: null })).toEqual({ status: 'error', text: 'Exit code 3' });
    expect(finalStatus({ code: 0, isSequence: true, assertion: checkExpectation(expectOk, { code: 0, stdout: 'ok' }) })).toEqual({ status: 'ok', text: 'All steps succeeded' });
  });
});
