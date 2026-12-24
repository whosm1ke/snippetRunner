// The window saves whole lists. These pin down the two ways that used to
// lose data: saving a list the window never managed to load, and rolling
// back run stats the main process had written in the meantime.
import fs from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from 'electron';
import { SNIPPETS_FILE, APP_SETTINGS_FILE, WATCH_TRIGGERS_FILE } from '../paths';
import { setWindowSender } from '../window-push';
import { readSnippets, writeSnippets, updateSnippets, saveSnippetsFromWindow, recordSnippetRun } from './snippets';
import { loadForWindow, assertWindowHasList } from './window-copy';
import { readAppSettings, updateAppSettings } from './app-settings';
import { laterOf, mergeRunStats } from './run-stats';

const dir = app.getPath('userData');
const sent: [string, unknown][] = [];
beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  sent.length = 0;
  setWindowSender((channel, payload) => sent.push([channel, payload]));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const past = (minutes: number): string => new Date(Date.now() - minutes * 60000).toISOString();

describe('a list the window could not load', () => {
  it('is not saved over, and arrives by itself once the file opens again', async () => {
    fs.mkdirSync(SNIPPETS_FILE);
    expect(() => loadForWindow('snippets')).toThrow(/Could not open snippets\.json/);
    expect(() => assertWindowHasList('snippets')).toThrow(/Not saved/);
    fs.rmdirSync(SNIPPETS_FILE);
    fs.writeFileSync(SNIPPETS_FILE, JSON.stringify([{ id: 'mine', name: 'Mine', command: 'x' }]));
    await vi.waitFor(() => expect(sent.some(([channel]) => channel === 'snippets-changed')).toBe(true), 5000);
    expect((sent.at(-1)![1] as { id: string }[]).map((s) => s.id)).toEqual(['mine']);
    expect(() => assertWindowHasList('snippets')).not.toThrow();
  });
});

describe('file-watch triggers the window could not load', () => {
  it('are not saved over until a load has worked', () => {
    fs.mkdirSync(WATCH_TRIGGERS_FILE);
    expect(() => loadForWindow('file-watch triggers')).toThrow();
    fs.rmdirSync(WATCH_TRIGGERS_FILE);
    expect(() => assertWindowHasList('file-watch triggers')).toThrow(/open this screen again/);
    loadForWindow('file-watch triggers');
    expect(() => assertWindowHasList('file-watch triggers')).not.toThrow();
  });
});

describe('saveSnippetsFromWindow', () => {
  it('keeps a scheduled run recorded after the window loaded its copy', () => {
    writeSnippets([{ id: 'a', name: 'a', command: 'x', runCount: 1, lastRunAt: past(60), schedule: { enabled: true, type: 'daily', lastRunAt: past(60) } }]);
    const windowCopy = readSnippets();
    updateSnippets((list) => {
      list[0].schedule!.lastRunAt = past(5);
      return list;
    });
    recordSnippetRun('a');
    windowCopy[0].name = 'renamed';
    const saved = saveSnippetsFromWindow(windowCopy);
    expect(saved[0].name).toBe('renamed');
    expect(saved[0].runCount).toBe(2);
    expect(saved[0].schedule!.lastRunAt! > past(6)).toBe(true);
  });

  it('is silent, while a change made by the main process is pushed to the window', () => {
    writeSnippets([{ id: 'a', name: 'a', command: 'x' }]);
    saveSnippetsFromWindow(readSnippets());
    expect(sent).toEqual([]);
    recordSnippetRun('a');
    expect(sent.map(([channel]) => channel)).toEqual(['snippets-changed']);
  });

  it('still lets the user delete snippets and switch a schedule off', () => {
    writeSnippets([{ id: 'a', name: 'a', schedule: { enabled: true, lastRunAt: past(5) } }, { id: 'b', name: 'b' }]);
    const saved = saveSnippetsFromWindow([{ id: 'a', name: 'a', schedule: null }]);
    expect(saved.map((s) => s.id)).toEqual(['a']);
    expect(saved[0].schedule).toBeNull();
  });
});

describe('run stats', () => {
  it('laterOf ignores unreadable and future timestamps', () => {
    const recent = past(5);
    expect(laterOf('garbage', recent)).toBe(recent);
    expect(laterOf(recent, past(60))).toBe(recent);
    expect(laterOf('2999-01-01T00:00:00Z', null)).toBeNull();
  });

  it('mergeRunStats leaves entries the disk does not know untouched', () => {
    const fresh = { id: 'new', runCount: 0, lastRunAt: null, schedule: null };
    expect(mergeRunStats([fresh], [])).toEqual([fresh]);
  });
});

describe('entries without an id', () => {
  it('get one that stays the same on the next read', () => {
    fs.writeFileSync(SNIPPETS_FILE, JSON.stringify([{ name: 'hand-written', command: 'x' }]));
    expect(readSnippets()[0].id).toBe(readSnippets()[0].id);
  });
});

describe('app settings', () => {
  it('hands out the same trigger token on every read', () => {
    const token = readAppSettings().trigger.token;
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    expect(readAppSettings().trigger.token).toBe(token);
    expect(JSON.parse(fs.readFileSync(APP_SETTINGS_FILE, 'utf8')).trigger.token).toBe(token);
  });

  it('survives an unreadable file without replacing it', () => {
    updateAppSettings((s) => ({ ...s, hotkey: 'Alt+Space' }));
    fs.renameSync(APP_SETTINGS_FILE, `${APP_SETTINGS_FILE}.real`);
    fs.mkdirSync(APP_SETTINGS_FILE);
    expect(readAppSettings().hotkey).toBe('Alt+Space');
    updateAppSettings((s) => ({ ...s, hasShownTrayHint: true }));
    fs.rmdirSync(APP_SETTINGS_FILE);
    fs.renameSync(`${APP_SETTINGS_FILE}.real`, APP_SETTINGS_FILE);
    expect(readAppSettings().hotkey).toBe('Alt+Space');
  });
});
