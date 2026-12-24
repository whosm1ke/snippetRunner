// File-watch triggers against real files and folders.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initFileWatchers, stopAllFileWatchers, syncFileWatchers, timing } from './fileWatcher';
import { readHistory } from './storage/history';
import { readSnippets, writeSnippets } from './storage/snippets';
import { writeWatchTriggers } from './storage/watchTriggers';

Object.assign(timing, { settleMs: 400, pathCheckMs: 300 });

const dir = app.getPath('userData');
const target = path.join(dir, 'watched');
const runs = (): number => readHistory().length;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const touch = (name = 'a.txt') => fs.writeFileSync(path.join(target, name), String(Math.random()));
const watch = async (command: string, watchedPath = target) => {
  writeSnippets([{ id: 's', name: 's', shell: 'node', command }]);
  writeWatchTriggers([{ id: 't', path: watchedPath, snippetId: 's', debounceMs: 100, enabled: true }]);
  initFileWatchers();
  await wait(150);
};
const until = (check: () => void, timeout = 6000) => vi.waitFor(check, timeout);

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => stopAllFileWatchers());
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('file-watch triggers', () => {
  it('a snippet that writes into the watched folder runs once per change, not forever', async () => {
    await watch(`require('fs').writeFileSync(${JSON.stringify(path.join(target, 'out.js'))}, String(Date.now()))`);
    touch();
    await until(() => expect(runs()).toBe(1));
    await wait(1000);
    expect(runs()).toBe(1);
    touch();
    await until(() => expect(runs()).toBe(2));
    await until(() => expect(readSnippets()[0].runCount).toBe(2));
  });

  it('changes during a run do not start a second one beside it', async () => {
    await watch('setTimeout(() => {}, 900)');
    for (let i = 0; i < 4; i++) {
      touch();
      await wait(250);
    }
    await wait(600);
    expect(runs()).toBe(1);
  });

  it('works again after the watched folder was deleted and came back', async () => {
    await watch('1');
    fs.rmSync(target, { recursive: true });
    await wait(300);
    fs.mkdirSync(target);
    await until(() => expect(runs()).toBeGreaterThan(0)); // coming back is a change
    await wait(600);
    const before = runs();
    touch();
    await until(() => expect(runs()).toBe(before + 1));
  });

  it('starts watching a path that only appears later, without a run for it', async () => {
    const later = path.join(dir, 'later');
    await watch('1', later);
    fs.mkdirSync(later);
    await wait(700);
    expect(runs()).toBe(0);
    fs.writeFileSync(path.join(later, 'x'), '1');
    await until(() => expect(runs()).toBe(1));
  });

  it('a single file is watched through being replaced on save, one run each', async () => {
    const file = path.join(target, 'one.txt');
    fs.writeFileSync(file, '1');
    await watch('1', file);
    for (const n of [1, 2]) {
      fs.writeFileSync(`${file}.tmp`, String(n));
      fs.renameSync(`${file}.tmp`, file);
      await until(() => expect(runs()).toBe(n));
      await wait(700);
      expect(runs()).toBe(n);
    }
  });

  it('switching a trigger off stops it', async () => {
    await watch('1');
    writeWatchTriggers([{ id: 't', path: target, snippetId: 's', debounceMs: 100, enabled: false }]);
    syncFileWatchers();
    touch();
    await wait(500);
    expect(runs()).toBe(0);
  });
});
