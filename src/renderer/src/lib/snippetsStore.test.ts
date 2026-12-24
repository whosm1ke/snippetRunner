import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Snippet } from '@shared/types';

// state.ts reads localStorage as it loads, so the module comes in after it exists.
let copyOfSnippet: typeof import('./snippetsStore').copyOfSnippet;
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  ({ copyOfSnippet } = await import('./snippetsStore'));
});

describe('copyOfSnippet', () => {
  const source = {
    id: 'a', name: 'Backup', pinned: true, runCount: 9, lastRunAt: '2026-01-01T00:00:00.000Z', env: [{ key: 'A', value: '1' }],
    schedule: { enabled: true, type: 'daily', dailyTime: '09:00', lastRunAt: '2026-01-01T09:00:00.000Z' }, externalSource: 'http://example.test/lib.json',
  } as unknown as Snippet;
  const now = new Date('2026-12-24T15:00:00.000Z');

  it('does not start a scheduled copy right away', () => {
    expect(copyOfSnippet(source, now).schedule).toMatchObject({ enabled: true, lastRunAt: now.toISOString() });
  });
  it('makes a copy of a library snippet the user\'s own', () => {
    expect(copyOfSnippet(source, now).externalSource).toBeNull();
  });
  it('shares nothing with the original', () => {
    const copy = copyOfSnippet(source, now);
    expect(copy).toMatchObject({ name: 'Backup (copy)', pinned: false, runCount: 0, lastRunAt: null });
    expect(copy.id).not.toBe('a');
    expect(copy.env![0]).not.toBe(source.env![0]);
  });
});
