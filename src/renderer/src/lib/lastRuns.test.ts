import { expect, it, vi } from 'vitest';

vi.mock('../store/useSnippetsVersion', () => ({ bumpSnippetsVersion: () => {} }));
const { lastRunFrom } = await import('./lastRuns');

const entry = (exitCode: number) => ({ id: 'h', snippetId: 's', snippetName: 's', command: '', exitCode, startedAt: '', durationMs: 1500, stdoutPreview: '', stderrPreview: '' });

it('judges a past run by the exit code its snippet expects', () => {
  expect(lastRunFrom(entry(0), null)).toEqual({ state: 'ok', short: '1.50 s' });
  expect(lastRunFrom(entry(2), null)).toEqual({ state: 'error', short: 'exit 2' });
  expect(lastRunFrom(entry(2), { exitCode: 2, outputContains: null })).toMatchObject({ state: 'ok' });
  expect(lastRunFrom({ ...entry(1), stderrPreview: 'Skipped — missing value(s) for: host.' }, { exitCode: 1, outputContains: null })).toEqual({ state: 'skipped', short: 'not run' });
});
