// Covers sanitizeSnippet()'s backfill/type-coercion behavior — the schema's
// single source of truth (CLAUDE.md). Pins down exact defaults and edge
// cases so a future refactor can't silently change what a hand-edited or
// older-schema snippets.json gets normalized into.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { afterAll, describe, it, expect } from 'vitest';
import { DEFAULT_SNIPPETS, sanitizeSnippet, readSnippets, saveSnippetsFromWindow, writeSnippets, VALID_SHELLS } from './snippets';
import { readPipelines } from './pipelines';

describe('sanitizeSnippet', () => {
  it('backfills every field with documented defaults for a minimal input', () => {
    const s = sanitizeSnippet({ name: 'Test' });
    expect(s.name).toBe('Test');
    expect(s.tag).toBe('misc');
    expect(s.command).toBe('');
    expect(s.pinned).toBe(false);
    expect(s.runCount).toBe(0);
    expect(s.lastRunAt).toBeNull();
    expect(s.cwd).toBeNull();
    expect(s.shell).toBe('powershell');
    expect(s.elevated).toBe(false);
    expect(s.steps).toBeNull();
    expect(s.env).toBeNull();
    expect(s.expect).toBeNull();
    expect(s.schedule).toBeNull();
    expect(s.background).toBe(false);
    expect(s.autoRestart).toBe(false);
    expect(typeof s.id).toBe('string');
    expect(s.id.length).toBeGreaterThan(0);
  });

  it('falls back to powershell for an invalid/unknown shell', () => {
    expect(sanitizeSnippet({ shell: 'bogus-shell' }).shell).toBe('powershell');
    for (const shell of VALID_SHELLS) {
      expect(sanitizeSnippet({ shell }).shell).toBe(shell);
    }
  });

  it('forces background false whenever steps is non-empty, even if background:true was requested', () => {
    const s = sanitizeSnippet({ steps: ['echo a', 'echo b'], background: true });
    expect(s.background).toBe(false);
    expect(s.steps).toEqual(['echo a', 'echo b']);
  });

  it('allows background:true for a single-command (no steps) snippet', () => {
    expect(sanitizeSnippet({ background: true }).background).toBe(true);
  });

  it('caps steps at 20 entries and 5000 chars each, drops empty ones', () => {
    const steps = Array.from({ length: 25 }, (_, i) => `step ${i}`);
    steps.push(''); // should be filtered
    const s = sanitizeSnippet({ steps });
    expect(s.steps).not.toBeNull();
    expect(s.steps!.length).toBe(20);
    expect(sanitizeSnippet({ steps: ['x'.repeat(6000)] }).steps![0].length).toBe(5000);
  });

  it('treats an empty steps array as null, not []', () => {
    expect(sanitizeSnippet({ steps: [] }).steps).toBeNull();
  });

  it('sanitizes env: trims/caps keys, caps values, drops empty-key entries, caps at 20', () => {
    const env = Array.from({ length: 25 }, (_, i) => ({ key: `K${i}`, value: `v${i}` }));
    env.push({ key: '', value: 'dropped' });
    const s = sanitizeSnippet({ env });
    expect(s.env).not.toBeNull();
    expect(s.env!.length).toBe(20);
    expect(s.env!.every((e) => e.key)).toBe(true);
  });

  it('returns null env for a non-array or all-empty-key input', () => {
    expect(sanitizeSnippet({ env: 'not-an-array' }).env).toBeNull();
    expect(sanitizeSnippet({ env: [{ key: '', value: 'x' }] }).env).toBeNull();
  });

  it('sanitizes expect: null unless exitCode or outputContains is meaningfully set', () => {
    expect(sanitizeSnippet({ expect: {} }).expect).toBeNull();
    expect(sanitizeSnippet({ expect: { exitCode: 0 } }).expect).toEqual({ exitCode: 0, outputContains: null });
    expect(sanitizeSnippet({ expect: { outputContains: 'OK' } }).expect).toEqual({ exitCode: null, outputContains: 'OK' });
  });

  it('sanitizes schedule: unknown type falls back to interval, dailyTime validated by regex, cron defaults applied', () => {
    expect(sanitizeSnippet({ schedule: { enabled: true, type: 'bogus' } }).schedule?.type).toBe('interval');
    expect(sanitizeSnippet({ schedule: { enabled: true, type: 'daily', dailyTime: 'not-a-time' } }).schedule?.dailyTime).toBe(
      '09:00'
    );
    expect(sanitizeSnippet({ schedule: { enabled: true, type: 'daily', dailyTime: '14:30' } }).schedule?.dailyTime).toBe(
      '14:30'
    );
    expect(sanitizeSnippet({ schedule: { enabled: true, type: 'cron' } }).schedule?.cronExpr).toBe('*/15 * * * *');
  });

  it('keeps a long emoji icon whole, and still caps ordinary text', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
    expect(sanitizeSnippet({ icon: family }).icon).toBe(family);
    expect(sanitizeSnippet({ icon: 'abcdefghijkl' }).icon).toBe('abcdefgh');
  });

  it('re-sanitizing an already-sanitized snippet is idempotent', () => {
    const once = sanitizeSnippet({ name: 'Idempotent', shell: 'cmd', steps: ['a', 'b'], env: [{ key: 'K', value: 'v' }] });
    const twice = sanitizeSnippet(once as unknown as Record<string, unknown>);
    expect(twice).toEqual(once);
  });
});

describe('saveSnippetsFromWindow', () => {
  const dir = app.getPath('userData');
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('refuses a value too long to keep whole and says which, leaving the file alone', () => {
    writeSnippets([{ id: 'a', name: 'Deploy', command: 'x' }]);
    const save = (more: object) => () => saveSnippetsFromWindow([{ id: 'a', name: 'Deploy', command: 'x', ...more }]);
    expect(save({ command: 'x'.repeat(5001) })).toThrow('"Deploy" was not saved. The command is 5,001 characters long, and the limit is 5,000.');
    expect(save({ steps: ['a', 'x'.repeat(5001)] })).toThrow(/Step 2 is 5,001 characters/);
    expect(save({ steps: Array.from({ length: 21 }, () => 'a') })).toThrow('There are 21 steps, and the limit is 20.');
    expect(save({ env: [{ key: 'K', value: 'x'.repeat(2001) }] })).toThrow(/environment variable K is 2,001/);
    expect(readSnippets()[0].command).toBe('x');
  });

  it('does not mind that the steps of a sequence are longer than one command together', () => {
    const steps = ['a'.repeat(4000), 'b'.repeat(4000)];
    expect(saveSnippetsFromWindow([{ id: 'a', name: 'n', command: steps.join('\n'), steps }])[0].steps).toEqual(steps);
  });
});

describe('the ready-made pipeline of a new library', () => {
  const file = (name: string) => path.join(app.getPath('userData'), name);
  const clear = () => ['snippets.json', 'pipelines.json'].forEach((f) => fs.rmSync(file(f), { force: true }));
  afterAll(clear);

  it('comes with a library that is being created, and its steps are in it', () => {
    clear();
    const ids = readSnippets().map((s) => s.id);
    const [first, ...more] = readPipelines();
    expect(more).toEqual([]);
    expect(first.nodes.map((n) => ids.includes(n.snippetId))).toEqual([true, true, true]);
    expect(first.edges.map((e) => [e.from, e.condition, e.to])).toEqual([['address', 'success', 'online'], ['address', 'failure', 'offline']]);
  });

  it('is never added to a library that exists', () => {
    clear();
    writeSnippets([{ id: 'mine', name: 'mine' }]);
    readSnippets();
    expect(readPipelines()).toEqual([]);
  });
});

describe('the ready-made snippets of a new library', () => {
  const ids = DEFAULT_SNIPPETS.map((s) => s.id);
  const firstOf = (...tags: string[]) => DEFAULT_SNIPPETS.findIndex((s) => tags.includes(s.tag));

  it('begin with what works on any computer', () => {
    expect(ids).toHaveLength(42);
    expect(new Set(ids).size).toBe(42);
    expect(ids.slice(0, 4)).toEqual(['top-cpu-processes', 'disk-space', 'system-uptime', 'ip-config']);
    expect(firstOf('git', 'npm', 'docker')).toBeGreaterThan(9); // out of reach of the digit keys
  });

  it('end with the ones that close or delete something', () => {
    expect(ids.slice(-7).sort()).toEqual(['clear-temp-files', 'docker-compose-down', 'docker-prune', 'flush-dns', 'kill-process-by-name', 'npm-cache-clean', 'restart-explorer']);
  });
});
