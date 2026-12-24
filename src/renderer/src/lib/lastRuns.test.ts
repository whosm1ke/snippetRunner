import { expect, it, vi } from 'vitest';

vi.mock('../store/useSnippetsVersion', () => ({ bumpSnippetsVersion: () => {} }));
const { lastRunFrom } = await import('./lastRuns');

const entry = (exitCode: number) => ({ id: 'h', snippetId: 's', snippetName: 's', command: '', exitCode, startedAt: '', durationMs: 1500, stdoutPreview: '', stderrPreview: '' });

it('judges a past run by the exit code its snippet expects', () => {
  expect(lastRunFrom(entry(0), null)).toEqual({ ok: true, short: '1.50 s' });
  expect(lastRunFrom(entry(2), null)).toEqual({ ok: false, short: 'exit 2' });
  expect(lastRunFrom(entry(2), { exitCode: 2, outputContains: null })).toMatchObject({ ok: true });
});
