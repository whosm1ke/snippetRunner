import { describe, it, expect } from 'vitest';
import type { HistoryEntry, Snippet } from '@shared/types';
import { findIssues, lastRunProblem, localFolderToCheck } from './healthIssues';

const run = (exitCode: number, stdoutPreview = '', stderrPreview = ''): HistoryEntry => ({ id: 'r', snippetId: 's', snippetName: 's', command: 'c', exitCode, startedAt: '', durationMs: 1, stdoutPreview, stderrPreview });
const expecting = (exitCode: number | null, outputContains: string | null = null) => ({ expect: { exitCode, outputContains } });

describe('localFolderToCheck', () => {
  it('only looks for folders that are on this PC and known', () => {
    expect(localFolderToCheck({ cwd: 'C:\\x', shell: 'powershell' })).toBe('C:\\x');
    expect(localFolderToCheck({ cwd: '/var/www', shell: 'ssh' })).toBeNull();
    expect(localFolderToCheck({ cwd: 'C:\\{{project}}', shell: 'cmd' })).toBeNull();
    expect(localFolderToCheck({ cwd: null, shell: 'cmd' })).toBeNull();
  });
});

describe('lastRunProblem', () => {
  it('reports a plain failure', () => {
    expect(lastRunProblem({ expect: null }, run(1))).toMatch(/with exit code 1$/);
    expect(lastRunProblem({ expect: null }, run(0))).toBeNull();
    expect(lastRunProblem({ expect: null }, undefined)).toBeNull();
  });

  it('goes by the expected exit code', () => {
    expect(lastRunProblem(expecting(1), run(1))).toBeNull();
    expect(lastRunProblem(expecting(1), run(0))).toMatch(/exit code 0 instead of 1/);
  });

  it('goes by the expected output, unless the history cut it', () => {
    expect(lastRunProblem(expecting(null, 'OK'), run(0, 'all OK'))).toBeNull();
    expect(lastRunProblem(expecting(null, 'OK'), run(0, '', 'OK'))).toBeNull();
    expect(lastRunProblem(expecting(null, 'OK'), run(0, 'no'))).toMatch(/did not contain “OK”/);
    expect(lastRunProblem(expecting(null, 'OK'), run(0, 'x'.repeat(4000)))).toBeNull();
    expect(lastRunProblem(expecting(null, 'OK'), run(2, 'OK'))).toMatch(/^Failed .* with exit code 2$/);
  });

  it('does not take a skipped run for an expected failure', () => {
    expect(lastRunProblem(expecting(1), run(1, '', 'Skipped — missing value(s) for: x.'))).toMatch(/^Skipped /);
  });
});

it('says when the last run failed', () => {
  const failed = { ...run(1), startedAt: new Date(2026, 11, 23, 23).toISOString() };
  expect(lastRunProblem({ expect: null }, failed, new Date(2026, 11, 24, 9))).toBe('Failed yesterday at 23:00 with exit code 1');
  const said = { ...failed, exitCode: 128, stderrPreview: '\r\nfatal: not a git repository\r\nmore' };
  expect(lastRunProblem({ expect: null }, said, new Date(2026, 11, 24, 9))).toBe('Failed yesterday at 23:00: fatal: not a git repository');
});

describe('findIssues', () => {
  const snippet = (id: string, o: Partial<Snippet> = {}) => ({ id, name: id, cwd: null, shell: 'powershell', expect: null, runBefore: null, runAfterThis: null, ...o }) as Snippet;

  it('lists only the snippets that need a look, with everything wrong with each', () => {
    const snippets = [snippet('fine', { cwd: 'C:\\here' }), snippet('moved', { cwd: 'C:\\gone', runAfterThis: 'deleted' }), snippet('chained', { runBefore: 'fine' }), snippet('fails')];
    const history = [{ ...run(2), snippetId: 'fails' }, { ...run(0), snippetId: 'fails' }, { ...run(0), snippetId: 'fine' }, { ...run(1), snippetId: 'fine' }];
    const found = findIssues(snippets, history, new Set(['C:\\gone']));
    expect(found.map((f) => f.snippet.id)).toEqual(['moved', 'fails']);
    expect(found[0]).toMatchObject({ state: 'warning', texts: ['The folder it runs in no longer exists: C:\\gone', 'The snippet that should run next was deleted'] });
    expect(found[0]).toMatchObject({ folderGone: true, run: null });
    expect(found[1]).toMatchObject({ folderGone: false, run: history[0] });
    expect(found[1].state).toBe('error');
    expect(found[1].texts).toEqual([expect.stringMatching(/with exit code 2$/)]);
  });
});
