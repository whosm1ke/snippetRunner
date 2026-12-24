// Placeholders in runs with nobody there to fill them in: the same names, in
// the same fields, as the window's own form asks for.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runUnattended } from './unattendedRun';
import { readHistory } from './storage/history';
import { sanitizeSnippet } from './storage/snippets';
import { writeVariables } from './storage/variables';

const dir = app.getPath('userData');
beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'проєкт'), { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const report = "process.stdin.on('data', (d) => console.log(JSON.stringify([process.env.TARGET, require('path').basename(process.cwd()), String(d), '{{порт-1}}'])))";
const snippet = sanitizeSnippet({
  id: 's',
  name: 's',
  shell: 'node',
  command: report,
  env: [{ key: 'TARGET', value: 'to {{хост}}' }],
  cwd: path.join(dir, '{{folder}}'),
  stdin: 'hello {{хост}}',
});

describe('placeholders in an unattended run', () => {
  it('are filled in everywhere the run uses them, whatever alphabet the name is in', async () => {
    writeVariables([{ id: '1', name: 'хост', value: 'prod' }, { id: '2', name: 'folder', value: 'not this one' }]);
    expect(await runUnattended(snippet, 'scheduled', false, { folder: 'проєкт', 'порт-1': '80' })).toEqual({ exitCode: 0, skipped: false, missingVariables: [] });
    expect(JSON.parse(readHistory()[0].stdoutPreview)).toEqual(['to prod', 'проєкт', 'hello prod', '80']);
  });

  it('without a value skip the run and are named, wherever they are', async () => {
    writeVariables([]);
    expect(await runUnattended(snippet, 'triggered', false)).toEqual({ exitCode: 1, skipped: true, missingVariables: ['порт-1', 'хост', 'folder'] });
    expect(readHistory()[0].stderrPreview).toContain('хост');
  });

  it("leave another tool's double braces alone", async () => {
    const docker = sanitizeSnippet({ id: 'd', name: 'd', shell: 'node', command: "console.log('{{.Names}} {{json .}}')" });
    await runUnattended(docker, 'scheduled', false);
    expect(readHistory()[0]).toMatchObject({ exitCode: 0, stdoutPreview: '{{.Names}} {{json .}}\n' });
  });
});
