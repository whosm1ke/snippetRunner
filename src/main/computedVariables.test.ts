import fs from 'node:fs';
import { app } from 'electron';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshComputedVariable, tickComputedVariables } from './computedVariables';
import { writeSnippets } from './storage/snippets';
import { readVariables, writeVariables } from './storage/variables';

const dir = app.getPath('userData');
const log = `${dir.replaceAll('\\', '/')}/runs.txt`;
const runs = (): number => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').length : 0);
const countRun = `require('fs').appendFileSync('${log}', 'x');`;
const value = (id: string): string | undefined => readVariables().find((v) => v.id === id)?.value;

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('computed variables', () => {
  it('keep the last good value when the source fails', async () => {
    writeSnippets([{ id: 's', name: 's', shell: 'node', command: "console.log('half'); process.exit(1)" }]);
    writeVariables([{ id: 'c', name: 'c', value: 'good', computed: { snippetId: 's' } }]);
    const [after] = await refreshComputedVariable('c');
    expect(after.value).toBe('good');
    expect(after.computed?.lastRefreshedAt).toBeNull();
  });

  it('take the output of a sequence without its step headings', async () => {
    writeSnippets([{ id: 's', name: 's', shell: 'node', steps: ["console.log('')", "console.log('main')"] }]);
    writeVariables([{ id: 'c', name: 'c', value: '', computed: { snippetId: 's' } }]);
    await refreshComputedVariable('c');
    expect(value('c')).toBe('main');
  });

  it('fill in placeholders of the source, or leave the value alone if one has none', async () => {
    writeSnippets([{ id: 's', name: 's', shell: 'node', command: "console.log('{{host}}')" }]);
    writeVariables([{ id: 'c', name: 'c', value: 'old', computed: { snippetId: 's' } }]);
    await refreshComputedVariable('c');
    expect(value('c')).toBe('old');
    writeVariables([...readVariables(), { id: 'h', name: 'host', value: 'prod' }]);
    await refreshComputedVariable('c');
    expect(value('c')).toBe('prod');
  });

  it('keep a variable added while the source was running', async () => {
    writeSnippets([{ id: 's', name: 's', shell: 'node', command: "setTimeout(() => console.log('fresh'), 300)" }]);
    writeVariables([{ id: 'c', name: 'c', value: 'old', computed: { snippetId: 's' } }]);
    const refresh = refreshComputedVariable('c');
    writeVariables([...readVariables(), { id: 'u', name: 'added', value: '1' }]);
    expect((await refresh).map((v) => [v.name, v.value])).toEqual([['c', 'fresh'], ['added', '1']]);
  });

  it('on an interval: run a failing source once per interval, and a slow one never twice at once', async () => {
    writeSnippets([{ id: 's', name: 's', shell: 'node', command: `${countRun} setTimeout(() => process.exit(1), 300)` }]);
    writeVariables([{ id: 'slow', name: 'c', value: '', computed: { snippetId: 's', refreshMode: 'interval', intervalMinutes: 5 } }]);
    const now = Date.now();
    await Promise.all([tickComputedVariables(now), tickComputedVariables(now + 30000), refreshComputedVariable('slow')]);
    expect(runs()).toBe(1);
    await tickComputedVariables(now + 60000);
    expect(runs()).toBe(1);
    await tickComputedVariables(now + 5 * 60000);
    expect(runs()).toBe(2);
  });
});
