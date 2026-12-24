// Subscribed libraries and imported files against a real local HTTP server.
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from 'electron';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLibrary, readLibraries, removeLibrary, syncLibrary } from './libraries';
import { importSnippets } from './foreign-snippets';
import { readSnippets, saveSnippetsFromWindow, writeSnippets } from './snippets';
import { fetchText } from '../fetch-text';

const dir = app.getPath('userData');
let feed: unknown = [];
let respond: ((req: http.IncomingMessage, res: http.ServerResponse) => void) | null = null;
const server = http.createServer((req, res) => (respond ? respond(req, res) : res.end(JSON.stringify(feed))));
let base = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  writeSnippets([]);
  respond = null;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const entry = (id: string | undefined, name: string, more = {}) => ({ id, name, command: 'x', ...more });
const url = (): string => `${base}/feed.json`;

describe('library sync', () => {
  it("never touches the user's own copy of a library snippet", async () => {
    feed = [entry('a', 'A')];
    const { libraries } = await addLibrary(url());
    const row = readSnippets()[0];
    saveSnippetsFromWindow([row, { ...row, id: 'snip-copy', name: 'my copy' }]);
    await syncLibrary(libraries[0].id);
    expect(readSnippets().map((s) => s.name)).toEqual(['my copy', 'A']);
    removeLibrary(libraries[0].id);
    expect(readSnippets().map((s) => s.name)).toEqual(['my copy']);
  });

  it('keeps the schedule the user gave a row, and brings new ones in switched off', async () => {
    const schedule = { enabled: true, type: 'interval', intervalMinutes: 5 };
    feed = [entry('a', 'A'), entry('b', 'B', { schedule })];
    const { libraries, snippets } = await addLibrary(url());
    expect(snippets.map((s) => s.schedule?.enabled)).toEqual([undefined, false]);
    saveSnippetsFromWindow(snippets.map((s) => (s.name === 'A' ? { ...s, pinned: true, schedule } : s)));
    const synced = (await syncLibrary(libraries[0].id)).snippets.find((s) => s.name === 'A')!;
    expect(synced.pinned).toBe(true);
    expect(synced.schedule).toMatchObject({ enabled: true, intervalMinutes: 5 });
  });

  it('gives every row its own id, the same one on each sync, and links between them follow', async () => {
    feed = [entry('git-pull', 'pull'), entry('b', 'B', { runBefore: 'git-pull', runAfterThis: 'not-in-feed' }), entry('b', 'B again'), entry(undefined, 'fourth'), entry('3', 'three')];
    const { libraries, snippets } = await addLibrary(url());
    expect(new Set(snippets.map((s) => s.id)).size).toBe(5);
    expect(snippets[1].runBefore).toBe(snippets[0].id);
    expect(snippets[1].runAfterThis).toBeNull();
    expect((await syncLibrary(libraries[0].id)).snippets.map((s) => s.id)).toEqual(snippets.map((s) => s.id));
  });

  it('subscribes once when asked twice at the same time', async () => {
    feed = [entry('a', 'A')];
    const results = await Promise.allSettled([addLibrary(url()), addLibrary(url())]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(readLibraries()).toHaveLength(1);
    expect(readSnippets()).toHaveLength(1);
  });

  it('refuses a feed that is not a list of snippets, leaving the rows it had', async () => {
    feed = [entry('a', 'A')];
    const { libraries } = await addLibrary(url());
    feed = [{ id: 'run-1', snippetName: 'x', command: 'x' }];
    await expect(syncLibrary(libraries[0].id)).rejects.toThrow(/no snippets in it/);
    expect(readSnippets()).toHaveLength(1);
  });
});

describe('fetchText', () => {
  it('follows redirects, but not forever', async () => {
    respond = (req, res) => (req.url === '/feed.json' ? res.writeHead(302, { Location: '/real.json' }).end() : res.end('hello'));
    expect(await fetchText(url())).toBe('hello');
    respond = (_req, res) => res.writeHead(302, { Location: '/again' }).end();
    await expect(fetchText(url())).rejects.toThrow('Too many redirects');
  });

  it('fails when the connection drops halfway or the server goes silent', async () => {
    respond = (req, res) => {
      res.writeHead(200, { 'Content-Length': 1000 }).write('[');
      setTimeout(() => req.socket.destroy(), 50);
    };
    await expect(fetchText(url())).rejects.toThrow();
    respond = (_req, res) => void res.writeHead(200).write('[');
    await expect(fetchText(url(), 300)).rejects.toThrow('Request timed out');
  });
});

describe('importSnippets', () => {
  it('keeps the links between imported snippets and drops those that lead outside the file', () => {
    writeSnippets([{ id: 'git-pull', name: 'local pull', command: 'x' }]);
    const { snippets, importedCount } = importSnippets([entry('a', 'A', { runAfterThis: 'b' }), entry('b', 'B', { runBefore: 'git-pull' })]);
    expect(importedCount).toBe(2);
    expect(snippets[1].runAfterThis).toBe(snippets[2].id);
    expect(snippets[2].runBefore).toBeNull();
  });

  it('makes a row exported from a library the user\'s own', () => {
    expect(importSnippets([entry('a', 'A', { externalSource: 'http://x/y' })]).snippets[0].externalSource).toBeNull();
  });

  it('refuses other files this app writes, and commands too long to keep whole', () => {
    expect(() => importSnippets([{ id: 'v', name: 'server', value: 'x' }])).toThrow(/no snippets in it/);
    expect(() => importSnippets([entry('a', 'Big', { command: 'x'.repeat(6000) })])).toThrow('Snippet "Big" can\'t be added. The command is 6,000 characters long, and the limit is 5,000.');
    expect(readSnippets()).toEqual([]);
  });
});
