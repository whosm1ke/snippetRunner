// The scheduler's tick against real files and real (tiny Node.js) runs: what
// is started, how often, and what it does to edits saved in the meantime.
import fs from 'node:fs';
import { app } from 'electron';
import writeFileAtomic from 'write-file-atomic';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tickScheduler } from './scheduler';
import { SNIPPETS_FILE } from './paths';
import { readSnippets, writeSnippets, saveSnippetsFromWindow } from './storage/snippets';
import { readPipelines, writePipelines } from './storage/pipelines';
import { readGroups, writeGroups } from './storage/groups';
import { writeVariables, readVariables } from './storage/variables';
import { refreshComputedVariable } from './computedVariables';
import { readHistory } from './storage/history';

const dir = app.getPath('userData');
const hourly = { enabled: true, type: 'interval', intervalMinutes: 60 };
const slow = 'setTimeout(() => {}, 500)';
const minutesLater = (n: number): Date => new Date(Date.now() + n * 60000);
const runsOf = (id: string): number => readHistory().filter((h) => h.snippetId === id).length;

beforeEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('tickScheduler', () => {
  it('does not start a job again while it is still running', async () => {
    writeSnippets([{ id: 'a', name: 'a', shell: 'node', command: slow, schedule: { ...hourly, intervalMinutes: 1 } }]);
    await Promise.all([tickScheduler(), tickScheduler(minutesLater(2)), tickScheduler(minutesLater(4))]);
    expect(runsOf('a')).toBe(1);
    await tickScheduler(minutesLater(6));
    expect(runsOf('a')).toBe(2);
  });

  it('does not let a slow job delay another one', async () => {
    writeSnippets([
      { id: 'slow', name: 'slow', shell: 'node', command: slow, schedule: hourly },
      { id: 'quick', name: 'quick', shell: 'node', command: '1', schedule: hourly },
    ]);
    await tickScheduler();
    expect(readHistory().map((h) => h.snippetId)).toEqual(['slow', 'quick']); // newest first: the quick one finished first
  });

  it('keeps everything the user saved while a job was running', async () => {
    writeSnippets([{ id: 'a', name: 'a', shell: 'node', command: slow, schedule: hourly }]);
    writePipelines([{ id: 'p', name: 'old name', nodes: [{ id: 'n', kind: 'delay', delaySeconds: 1 }], schedule: hourly }]);
    writeGroups([{ id: 'g', name: 'g', snippetIds: ['a'], schedule: hourly }]);
    const tick = tickScheduler();
    writeSnippets([...readSnippets(), { id: 'new', name: 'new' }]);
    writePipelines(readPipelines().map((p) => ({ ...p, name: 'new name' })));
    writeGroups([...readGroups(), { id: 'g2', name: 'g2' }]);
    await tick;
    expect(readSnippets().map((s) => s.id)).toEqual(['a', 'new']);
    expect(readSnippets()[0].runCount).toBe(2); // once on its own schedule, once in the group
    expect(readPipelines()[0].name).toBe('new name');
    expect(readGroups().map((g) => [g.id, g.runCount])).toEqual([['g', 1], ['g2', 0]]);
  });

  it('runs a due job once, not on every tick, when its file cannot be written', async () => {
    writeSnippets([{ id: 'a', name: 'a', shell: 'node', command: '1', schedule: hourly }]);
    const realWrite = writeFileAtomic.sync;
    vi.spyOn(writeFileAtomic, 'sync').mockImplementation(((file: string, ...rest: [string, 'utf8']) => {
      if (file === SNIPPETS_FILE) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });
      realWrite(file, ...rest);
    }) as typeof writeFileAtomic.sync);
    for (let i = 0; i < 3; i++) await tickScheduler(new Date(Date.now() + i * 30000));
    expect(runsOf('a')).toBe(1);
    await tickScheduler(minutesLater(61));
    expect(runsOf('a')).toBe(2);
  });

  it('skips a list it cannot read, and still runs the others', async () => {
    fs.mkdirSync(SNIPPETS_FILE);
    writePipelines([{ id: 'p', name: 'P', nodes: [{ id: 'n', kind: 'gate' }], schedule: hourly }]);
    await tickScheduler();
    expect(readHistory().map((h) => h.snippetName)).toEqual(['P (scheduled pipeline)']);
    expect(fs.statSync(SNIPPETS_FILE).isDirectory()).toBe(true);
  });

  it('does not count a run that was skipped for a missing value', async () => {
    writeSnippets([{ id: 'a', name: 'a', shell: 'node', command: '{{nowhere}}', schedule: hourly }]);
    await tickScheduler();
    await tickScheduler(new Date(Date.now() + 30000));
    expect(runsOf('a')).toBe(1);
    expect(readSnippets()[0]).toMatchObject({ runCount: 0, lastRunAt: null });
  });
});

describe('daily schedules', () => {
  // Fixed local times: the slot is 09:00 on every one of these days.
  const at = (day: number, hour: number, minute = 0): Date => new Date(2026, 0, day, hour, minute);
  const daily = { enabled: true, type: 'daily', dailyTime: '09:00' };
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());
  const tickAt = async (now: Date): Promise<number> => {
    vi.setSystemTime(now);
    await tickScheduler(now);
    return runsOf('a');
  };

  it('switched on after its time, it first runs the next day', async () => {
    vi.setSystemTime(at(5, 15));
    saveSnippetsFromWindow([{ id: 'a', name: 'a', shell: 'node', command: '1', schedule: daily }]);
    expect(await tickAt(at(5, 15, 1))).toBe(0);
    expect(await tickAt(at(6, 9, 0))).toBe(1);
    expect(await tickAt(at(6, 9, 1))).toBe(1);
  });

  it('switched on before its time, it still runs when the app is only opened later that day', async () => {
    vi.setSystemTime(at(5, 8));
    saveSnippetsFromWindow([{ id: 'a', name: 'a', shell: 'node', command: '1', schedule: daily }]);
    expect(await tickAt(at(5, 11))).toBe(1);
  });

  it('moved to a time that has already passed today, it waits for tomorrow', async () => {
    vi.setSystemTime(at(5, 8));
    saveSnippetsFromWindow([{ id: 'a', name: 'a', shell: 'node', command: '1', schedule: daily }]);
    expect(await tickAt(at(5, 9))).toBe(1);
    vi.setSystemTime(at(5, 15));
    saveSnippetsFromWindow(readSnippets().map((s) => ({ ...s, schedule: { ...s.schedule, dailyTime: '14:00' } })));
    expect(await tickAt(at(5, 15, 1))).toBe(1);
    expect(await tickAt(at(6, 14, 1))).toBe(2);
  });

  it('from a file without timestamps, it counts from the first time it is seen, and is not forgotten after that', async () => {
    writeSnippets([{ id: 'a', name: 'a', shell: 'node', command: '1', schedule: daily }]);
    expect(await tickAt(at(5, 10))).toBe(0);
    expect(await tickAt(at(6, 10))).toBe(1); // the app was closed at 09:00 — caught up, as before
  });

  it('is unaffected by unrelated edits', async () => {
    vi.setSystemTime(at(5, 8));
    saveSnippetsFromWindow([{ id: 'a', name: 'a', shell: 'node', command: '1', schedule: daily }]);
    vi.setSystemTime(at(5, 10));
    saveSnippetsFromWindow(readSnippets().map((s) => ({ ...s, name: 'renamed', schedule: { ...s.schedule, activeFrom: undefined } })));
    expect(await tickAt(at(5, 10, 1))).toBe(1);
  });
});

describe('refreshComputedVariable', () => {
  it('keeps a variable added while the source snippet was running', async () => {
    writeSnippets([{ id: 's', name: 's', shell: 'node', command: "setTimeout(() => console.log('fresh'), 300)" }]);
    writeVariables([{ id: 'c', name: 'c', value: 'old', computed: { snippetId: 's' } }]);
    const refresh = refreshComputedVariable('c');
    writeVariables([...readVariables(), { id: 'u', name: 'added', value: '1' }]);
    expect((await refresh).map((v) => [v.name, v.value])).toEqual([['c', 'fresh'], ['added', '1']]);
  });
});
