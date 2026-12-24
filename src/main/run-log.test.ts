import fs from 'node:fs';
import { app } from 'electron';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hideSecrets } from './run-log';
import { runUnattended } from './unattendedRun';
import { sanitizeSnippet } from './storage/snippets';
import { writeVariables } from './storage/variables';
import { readHistory } from './storage/history';
import { HISTORY_FILE, VARIABLES_FILE } from './paths';

const dir = app.getPath('userData');
beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('hideSecrets', () => {
  const name = (s: { name: string }) => `{{${s.name}}}`;

  it('replaces every occurrence, the longest value first, and never inside what it has just put in', () => {
    const secrets = [{ name: 'short', value: 'tok' }, { name: 'token', value: 'tok-long.*' }];
    expect(hideSecrets('a tok-long.* b tok c', secrets, name)).toBe('a {{token}} b {{short}} c');
  });

  it('finds a multi-line value printed with Windows line ends', () => {
    expect(hideSecrets('<a\r\nb>', [{ name: 'key', value: 'a\nb' }], name)).toBe('<{{key}}>');
  });

  it('leaves text alone when a secret is empty or there is none', () => {
    expect(hideSecrets('abc', [{ name: 'x', value: '' }], name)).toBe('abc');
    expect(hideSecrets('abc', [], name)).toBe('abc');
  });
});

describe('history of an unattended run', () => {
  const echo = sanitizeSnippet({ id: 's', name: 's', shell: 'node', command: "console.log('sent {{token}} to {{host}}'); process.stdin.on('data', (d) => console.log('stdin ' + d))", stdin: 'typed in' });

  it('holds neither the secret nor its traces in the output, but keeps the rest', async () => {
    writeVariables([{ id: '1', name: 'token', value: 'S3CRET', secret: true }, { id: '2', name: 'host', value: 'prod', secret: false }]);
    await runUnattended(echo, 'scheduled', false);
    expect(fs.readFileSync(HISTORY_FILE, 'utf8')).not.toContain('S3CRET');
    const [entry] = readHistory();
    expect(entry.command).toContain("'sent {{token}} to prod'");
    expect(entry.stdoutPreview).toContain('sent •••• to prod');
    expect(entry.stdoutPreview).toContain('stdin typed in');
  });

  it("hides a schedule's own value for a secret variable, too", async () => {
    writeVariables([{ id: '1', name: 'token', value: 'S3CRET', secret: true }, { id: '2', name: 'host', value: 'prod', secret: false }]);
    await runUnattended(echo, 'scheduled', false, { token: 'OTHER-S3CRET' });
    expect(readHistory()[0].stdoutPreview).toContain('sent •••• to prod');
    expect(fs.readFileSync(HISTORY_FILE, 'utf8')).not.toContain('OTHER');
  });

  it('is a finished run even when a captured value cannot be saved', async () => {
    fs.mkdirSync(VARIABLES_FILE);
    const snippet = sanitizeSnippet({ id: 's', name: 's', shell: 'node', command: "console.log('id: 7')", captures: [{ variable: 'id', pattern: '\\d+' }] });
    expect(await runUnattended(snippet, 'scheduled', false)).toMatchObject({ exitCode: 0, skipped: false });
  });

  it('still hides them while variables.json is locked', async () => {
    writeVariables([{ id: '1', name: 'token', value: 'S3CRET', secret: true }]);
    await runUnattended(sanitizeSnippet({ ...echo, command: '1' }), 'scheduled', false); // read once
    fs.rmSync(VARIABLES_FILE);
    fs.mkdirSync(VARIABLES_FILE);
    await runUnattended(sanitizeSnippet({ ...echo, command: "console.log('S3CRET')" }), 'scheduled', false);
    expect(fs.readFileSync(HISTORY_FILE, 'utf8')).not.toContain('S3CRET');
  });
});
