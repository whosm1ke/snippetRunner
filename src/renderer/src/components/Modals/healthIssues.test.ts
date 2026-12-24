import { describe, it, expect } from 'vitest';
import type { HistoryEntry } from '@shared/types';
import { lastRunProblem, localFolderToCheck } from './healthIssues';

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
    expect(lastRunProblem({ expect: null }, run(1))).toMatch(/exit code 1\)/);
    expect(lastRunProblem({ expect: null }, run(0))).toBeNull();
    expect(lastRunProblem({ expect: null }, undefined)).toBeNull();
  });

  it('goes by the expected exit code', () => {
    expect(lastRunProblem(expecting(1), run(1))).toBeNull();
    expect(lastRunProblem(expecting(1), run(0))).toMatch(/exit code 0, expected 1/);
  });

  it('goes by the expected output, unless the history cut it', () => {
    expect(lastRunProblem(expecting(null, 'OK'), run(0, 'all OK'))).toBeNull();
    expect(lastRunProblem(expecting(null, 'OK'), run(0, '', 'OK'))).toBeNull();
    expect(lastRunProblem(expecting(null, 'OK'), run(0, 'no'))).toMatch(/did not contain "OK"/);
    expect(lastRunProblem(expecting(null, 'OK'), run(0, 'x'.repeat(4000)))).toBeNull();
    expect(lastRunProblem(expecting(null, 'OK'), run(2, 'OK'))).toMatch(/exit code 2/);
  });

  it('does not take a skipped run for an expected failure', () => {
    expect(lastRunProblem(expecting(1), run(1, '', 'Skipped — missing value(s) for: x.'))).toMatch(/was skipped/);
  });
});
