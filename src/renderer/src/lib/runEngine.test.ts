import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snippet } from '@shared/types';

vi.mock('./toast', () => ({ showToast: vi.fn(), dismissToast: vi.fn() })); // the real one draws into the page

const api = {
  runCommand: vi.fn(),
  saveSnippets: vi.fn(async (list: Snippet[]) => structuredClone(list)),
  getHistory: vi.fn(async () => []),
};
const snip = (id: string, o: Partial<Snippet> = {}): Snippet =>
  ({ id, name: id, tag: 't', command: id, steps: null, runCount: 0, lastRunAt: null, schedule: null, runBefore: null, runAfterThis: null, expect: null, captures: null, env: null, cwd: null, stdin: null, ...o }) as Snippet;

// No card is on the page in any of these: what a run produces must not depend on one.
let engine: typeof import('./runEngine');
let state: typeof import('../../modules/state').state;
beforeAll(async () => {
  vi.stubGlobal('window', { electronAPI: api, matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null, hasFocus: () => true });
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  engine = await import('./runEngine');
  ({ state } = await import('../../modules/state'));
});
beforeEach(() => {
  state.runs = {};
  state.snippetsStatus = 'ready';
  api.runCommand.mockReset().mockImplementation(async ({ command }) => ({ code: 0, stdout: `out ${command}`, stderr: '' }));
});

describe('runSnippet', () => {
  it('keeps the result although the card is not on screen, and counts the run once', async () => {
    const a = snip('a');
    state.snippets.splice(0, Infinity, a);
    const run = engine.runSnippet(a);
    expect(state.runs.a).toMatchObject({ running: true, status: 'running' });
    await run;
    expect(state.runs.a).toMatchObject({ running: false, status: 'ok', text: 'Done', copyText: 'out a' });
    expect(a.runCount).toBe(1);
  });
  it('does not start again while it is running', async () => {
    const a = snip('a');
    state.snippets.splice(0, Infinity, a);
    const first = engine.runSnippet(a);
    expect(await engine.runSnippet(a)).toBeNull();
    await first;
    expect(api.runCommand).toHaveBeenCalledTimes(1);
  });
  it('runs a chain once, in order, even when it points back at itself', async () => {
    const list = [snip('login', { runAfterThis: 'login' }), snip('build', { runBefore: 'login', runAfterThis: 'deploy' }), snip('deploy', { runAfterThis: 'build' })];
    state.snippets.splice(0, Infinity, ...list);
    await engine.runSnippet(list[1]);
    expect(state.runs.build.sections.map((s) => [s.role, s.name])).toEqual([['before', 'login'], [null, 'build'], ['after', 'deploy']]);
    expect(state.runs.build.note).toBe('3 snippets ran in a chain');
  });
  it('says when what runs after it failed, without calling the run itself a failure', async () => {
    api.runCommand.mockImplementation(async ({ command }) => ({ code: command === 'smoke' ? 1 : 0, stdout: '', stderr: '' }));
    const list = [snip('deploy', { runAfterThis: 'smoke' }), snip('smoke')];
    state.snippets.splice(0, Infinity, ...list);
    await engine.runSnippet(list[0]);
    expect(state.runs.deploy).toMatchObject({ status: 'ok', note: expect.stringContaining('but “smoke” failed') });
  });
  it('does not run a snippet whose "run before" failed', async () => {
    api.runCommand.mockResolvedValue({ code: 1, stdout: '', stderr: 'no' });
    const list = [snip('login'), snip('build', { runBefore: 'login' })];
    state.snippets.splice(0, Infinity, ...list);
    await engine.runSnippet(list[1]);
    expect(api.runCommand).toHaveBeenCalledTimes(1);
    expect(state.runs.build).toMatchObject({ status: 'error', text: 'Not run' });
  });
});
