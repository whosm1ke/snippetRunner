import { describe, expect, it } from 'vitest';
import type { HistoryEntry, Snippet } from '@shared/types';
import { commandLine, historyRows } from './historyRows';

const now = new Date(2026, 11, 24, 21, 30);
const run = (o: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: 'r', snippetId: 's', snippetName: 'Backup', command: 'backup', exitCode: 0, startedAt: new Date(2026, 11, 24, 9, 5).toISOString(), durationMs: 290, stdoutPreview: '', stderrPreview: '', ...o,
});
const snippet = (o: object = {}) => ({ id: 's', name: 'Backup', expect: null, ...o }) as Snippet;
const row = (entry: HistoryEntry, snippets: Snippet[] = [snippet()]) => historyRows([entry], snippets, '', now)[0];

describe('an entry', () => {
  it('says when it ran and how long it took, or its exit code', () => {
    expect(row(run())).toMatchObject({ name: 'Backup', command: 'backup', state: 'ok', meta: '09:05 · 0.29 s' });
    expect(row(run({ exitCode: 1 }))).toMatchObject({ state: 'error', meta: '09:05 · exit 1' });
  });

  it('is a success when it ended with the expected exit code', () => {
    const expecting = [snippet({ expect: { exitCode: 1, outputContains: null } })];
    expect(row(run({ exitCode: 1 }), expecting).state).toBe('ok');
    expect(row(run({ exitCode: 0 }), expecting).state).toBe('error');
  });

  it('says what started it, apart from the name', () => {
    expect(row(run({ snippetName: 'Backup (scheduled)' }))).toMatchObject({ name: 'Backup', meta: '09:05 · scheduled · 0.29 s' });
    expect(row(run({ snippetName: 'Backup (file-watch)' }))).toMatchObject({ name: 'Backup', meta: '09:05 · file changed · 0.29 s' });
    expect(row(run({ snippetName: 'Backup (in pipeline my pipe (old))' }))).toMatchObject({ name: 'Backup', meta: '09:05 · my pipe (old) · 0.29 s' });
    expect(row(run({ snippetName: 'Copy (2) (in group Morning)' }))).toMatchObject({ name: 'Copy (2)', meta: '09:05 · Morning · 0.29 s' });
    expect(row(run({ snippetName: 'Copy (2)' }))).toMatchObject({ name: 'Copy (2)', meta: '09:05 · 0.29 s' });
  });

  it('leaves a name alone that only looks like that', () => {
    expect(row(run({ snippetName: 'Backup (scheduled)' }), [snippet({ name: 'Backup (scheduled)' })])).toMatchObject({ name: 'Backup (scheduled)', meta: '09:05 · 0.29 s' });
  });

  it('counts the parts of a scheduled pipeline or group', () => {
    expect(row(run({ snippetId: null, snippetName: 'Release (scheduled pipeline)', command: 'a\n---\n[gate]\n---\nb' }))).toMatchObject({ name: 'Release', command: 'pipeline, 3 steps' });
    expect(row(run({ snippetId: null, snippetName: 'Morning (scheduled group)', command: 'a' })).command).toBe('group, 1 snippet');
  });

  it('that was skipped did not fail', () => {
    expect(row(run({ exitCode: 1, stderrPreview: 'Skipped — missing value(s) for: x.' }))).toMatchObject({ state: 'skipped', meta: '09:05 · not run' });
  });

  it('survives a broken date', () => {
    expect(row(run({ startedAt: '' }))).toMatchObject({ heading: 'Unknown date', meta: '0.29 s' });
  });
});

describe('the list', () => {
  const entries = [run(), run({ snippetName: 'Build' }), run({ startedAt: new Date(2026, 11, 23, 9).toISOString(), stdoutPreview: 'ECONNREFUSED' })];

  it('has one heading per day', () => {
    expect(historyRows(entries, [], '', now).map((r) => r.heading)).toEqual(['Today', null, 'Yesterday']);
  });

  it('is searched by name, command and output', () => {
    expect(historyRows(entries, [], ' build ', now).map((r) => r.name)).toEqual(['Build']);
    expect(historyRows(entries, [], 'econnrefused', now).map((r) => r.heading)).toEqual(['Yesterday']);
    expect(historyRows(entries, [], 'nothing', now)).toEqual([]);
  });
});

it('a command is shown as one line of a sensible length', () => {
  expect(commandLine('git add .\r\n  git commit\n')).toBe('git add . ; git commit');
  expect(commandLine('x'.repeat(400))).toHaveLength(301);
});
