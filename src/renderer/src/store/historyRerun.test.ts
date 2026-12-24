import { describe, it, expect } from 'vitest';
import type { HistoryEntry, Variable } from '@shared/types';
import { SnippetSchema } from '@shared/types';
import { planRerun, splitSteps } from './historyRerun';

const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({ id: 'r', snippetId: 's', snippetName: 'S', command: 'x', exitCode: 0, startedAt: '', durationMs: 1, stdoutPreview: '', stderrPreview: '', ...over });
const snippet = (over: object) => SnippetSchema.parse({ id: 's', name: 'S', command: 'x', ...over });
const variable = (name: string, value: string): Variable => ({ id: name, name, value, secret: true, computed: null });
const reason = (plan: ReturnType<typeof planRerun>) => (plan.ok ? '' : plan.reason);

describe('planRerun', () => {
  it('runs the past command with the settings of its snippet', () => {
    const py = snippet({ shell: 'python', cwd: 'C:\\x', command: 'print(2)' });
    expect(planRerun(entry({ command: 'print(1)' }), [py], [])).toEqual({ ok: true, snippet: py, command: 'print(1)', steps: null });
  });

  it('never guesses a shell when the snippet is gone or the entry is a whole run', () => {
    expect(reason(planRerun(entry({}), [], []))).toMatch(/was deleted/);
    expect(reason(planRerun(entry({ snippetId: null, snippetName: 'G (scheduled group)' }), [snippet({})], []))).toMatch(/Groups screen/);
    expect(reason(planRerun(entry({ snippetId: null, snippetName: 'P (scheduled pipeline)' }), [snippet({})], []))).toMatch(/Pipelines screen/);
  });

  it('puts a secret back in place of its name, literally', () => {
    expect(planRerun(entry({ command: 'login {{token}}' }), [snippet({})], [variable('token', 'a$&b')])).toMatchObject({ ok: true, command: 'login a$&b' });
  });

  it('says which value is missing instead of running the literal text', () => {
    expect(reason(planRerun(entry({ command: 'ping {{host}}' }), [snippet({})], []))).toMatch(/no value for \{\{host\}\}/);
  });

  it('fills in the environment, folder and stdin from variables, or refuses', () => {
    const s = snippet({ env: [{ key: 'T', value: '{{t}}' }], cwd: 'C:\\{{t}}', stdin: '{{t}}' });
    expect(planRerun(entry({}), [s], [variable('t', '1')])).toMatchObject({ ok: true, snippet: { env: [{ key: 'T', value: '1' }], cwd: 'C:\\1', stdin: '1' } });
    expect(reason(planRerun(entry({}), [s], []))).toMatch(/no value for \{\{t\}\}/);
  });

  it('runs a sequence as steps', () => {
    const seq = snippet({ steps: ['a {{t}}', 'b'] });
    expect(planRerun(entry({ command: 'a {{t}}\nb', stdoutPreview: '--- step 1 ---\n' }), [seq], [variable('t', '1\n2')])).toMatchObject({ ok: true, steps: ['a 1\n2', 'b'] });
    expect(reason(planRerun(entry({ command: 'a\nb', stdoutPreview: '--- step 1 ---\n' }), [snippet({})], []))).toMatch(/have changed/);
  });
});

describe('splitSteps', () => {
  it('follows the current steps when the line count still matches', () => {
    expect(splitSteps('a\nb\nc', ['x\ny', 'z'])).toEqual(['a\nb', 'c']);
  });

  it('takes one step per line when steps were added or removed', () => {
    expect(splitSteps('a\nb\nc', ['x', 'y'])).toEqual(['a', 'b', 'c']);
  });

  it('gives up when it cannot tell', () => {
    expect(splitSteps('a\nb\nc', ['x\ny'])).toBeNull();
    expect(splitSteps('a', null)).toBeNull();
  });
});
