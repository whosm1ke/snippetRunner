// A data file that can't be read right now must never be mistaken for an
// empty one: the next save would replace the user's library with defaults.
// A folder in the file's place stands in for "locked" — any read error that
// isn't "no such file" takes the same path, and it works on every OS.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from 'electron';
import { readJsonFileSafe, writeJsonFileAtomic, StorageError } from './json-file';
import { setWindowSender } from './window-push';

const dir = app.getPath('userData');
let n = 0;
let file = '';
const sent: [string, unknown][] = [];
const copies = () => fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'));

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, `list${n++}.json`); // a new name each time: what was already reported or copied is remembered per file
  sent.length = 0;
  setWindowSender((channel, payload) => sent.push([channel, payload]));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('readJsonFileSafe', () => {
  it('gives the fallback for a missing file', () => {
    expect(readJsonFileSafe(file, ['default'])).toEqual(['default']);
  });

  it('throws a readable error for a file it cannot open, instead of the fallback', () => {
    fs.mkdirSync(file);
    expect(() => readJsonFileSafe(file, ['default'])).toThrow(StorageError);
    expect(() => readJsonFileSafe(file, ['default'])).toThrow(/Could not open list\d+\.json/);
  });

  it('reports the problem to the window once, not on every attempt, and again after a recovery', () => {
    fs.mkdirSync(file);
    for (let i = 0; i < 3; i++) expect(() => readJsonFileSafe(file, [])).toThrow();
    expect(sent.map(([channel]) => channel)).toEqual(['storage-error']);
    expect(sent[0][1]).toMatchObject({ file: path.basename(file), operation: 'read' });
    fs.rmdirSync(file);
    fs.writeFileSync(file, '[]');
    readJsonFileSafe(file, []);
    fs.rmSync(file);
    fs.mkdirSync(file);
    expect(() => readJsonFileSafe(file, [])).toThrow();
    expect(sent).toHaveLength(2);
  });

  it('keeps one copy of a broken file per distinct content, however often it is read', () => {
    fs.writeFileSync(file, '{bad');
    for (let i = 0; i < 4; i++) expect(readJsonFileSafe(file, [], Array.isArray)).toEqual([]);
    expect(copies()).toHaveLength(1);
    fs.writeFileSync(file, '{bad again');
    readJsonFileSafe(file, [], Array.isArray);
    expect(copies()).toHaveLength(2);
  });

  it('reads a file with a UTF-8 BOM', () => {
    fs.writeFileSync(file, '\ufeff[1]');
    expect(readJsonFileSafe(file, [])).toEqual([1]);
  });
});

describe('writeJsonFileAtomic', () => {
  it('refuses to replace a file that could not be read and still cannot be', () => {
    fs.mkdirSync(file);
    expect(() => readJsonFileSafe(file, [])).toThrow();
    expect(() => writeJsonFileAtomic(file, ['new'])).toThrow(StorageError);
    expect(fs.statSync(file).isDirectory()).toBe(true);
  });

  it('writes again once the file can be read', () => {
    fs.mkdirSync(file);
    expect(() => readJsonFileSafe(file, [])).toThrow();
    fs.rmdirSync(file);
    fs.writeFileSync(file, '["old"]');
    writeJsonFileAtomic(file, ['new']);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(['new']);
  });

  it('says which file could not be saved', () => {
    fs.mkdirSync(file);
    expect(() => writeJsonFileAtomic(file, [])).toThrow(/Could not save list\d+\.json/);
    expect(sent.at(-1)?.[1]).toMatchObject({ file: path.basename(file), operation: 'write' });
  });
});
