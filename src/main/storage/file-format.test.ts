// The data files must stay readable by, and unchanged for, earlier versions:
// this pins down every key each of them may hold. A failure here means a
// change to the file format, not a test to update.
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { app } from 'electron';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { tickScheduler } from '../scheduler';
import { refreshComputedVariable } from '../computedVariables';
import { runUnattended } from '../unattendedRun';
import { updateAppSettings } from './app-settings';
import { importSnippets } from './foreign-snippets';
import { saveGroupsFromWindow } from './groups';
import { addLibrary } from './libraries';
import { savePipelinesFromWindow } from './pipelines';
import { findSnippet, readSnippets, saveSnippetsFromWindow, writeSnippets } from './snippets';
import { writeVariables } from './variables';
import { writeWatchTriggers } from './watchTriggers';

const dir = app.getPath('userData');
const SCHEDULE = ['enabled', 'type', 'intervalMinutes', 'dailyTime', 'cronExpr', 'lastRunAt', 'paramValues', 'paramValues.x'].map((key) => `schedule.${key}`);
const EXPECTED: Record<string, string[]> = {
  'snippets.json': [
    'id', 'name', 'tag', 'command', 'pinned', 'runCount', 'lastRunAt', 'cwd', 'shell', 'elevated', 'steps', 'stdin', 'icon', 'notes',
    'env', 'env.key', 'env.value', 'expect', 'expect.exitCode', 'expect.outputContains', 'runAfterThis', 'runBefore', 'stopOnStepError',
    'schedule', ...SCHEDULE, 'background', 'autoRestart', 'externalSource', 'captures', 'captures.variable', 'captures.pattern',
    'ssh', 'ssh.host', 'ssh.port', 'ssh.username', 'ssh.identityFile',
  ],
  'groups.json': ['id', 'name', 'description', 'snippetIds', 'runCount', 'lastRunAt', 'schedule', ...SCHEDULE],
  'pipelines.json': [
    'id', 'name', 'description', 'nodes', 'schedule', ...SCHEDULE, 'maxConcurrency', 'edges', 'edges.id', 'edges.from', 'edges.to', 'edges.condition', 'edges.value',
    ...['id', 'kind', 'snippetId', 'subPipelineId', 'groupId', 'delaySeconds', 'label', 'retries', 'retryDelaySeconds', 'joinMode', 'x', 'y'].map((key) => `nodes.${key}`),
  ],
  'variables.json': ['id', 'name', 'value', 'secret', 'computed', 'computed.snippetId', 'computed.refreshMode', 'computed.intervalMinutes', 'computed.lastRefreshedAt'],
  'watch-triggers.json': ['id', 'path', 'snippetId', 'debounceMs', 'enabled', 'paramValues', 'paramValues.x'],
  'libraries.json': ['id', 'url', 'name', 'lastSyncedAt', 'lastSyncCount'],
  'history.json': ['id', 'snippetId', 'snippetName', 'command', 'exitCode', 'startedAt', 'durationMs', 'stdoutPreview', 'stderrPreview'],
  'app-settings.json': ['hotkey', 'hasShownTrayHint', 'windowSize', 'windowSize.width', 'windowSize.height', 'trigger', 'trigger.enabled', 'trigger.port', 'trigger.token'],
};

/** Every key path in a parsed file, with array positions left out. */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => keyPaths(item, prefix));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [prefix + key, ...keyPaths(inner, `${prefix}${key}.`)]);
}

const feed = http.createServer((_req, res) => res.end(JSON.stringify([{ id: 'r', name: 'remote', command: '1', extra: 1 }])));
beforeAll(async () => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await new Promise<void>((resolve) => feed.listen(0, '127.0.0.1', resolve));

  // Every way a file gets written, each entry carrying a key that isn't ours
  // and the one a test build once added to schedules.
  const strange = { unknownKey: 1 };
  const schedule = { enabled: true, type: 'daily', dailyTime: '00:00', paramValues: { x: '1' }, activeFrom: '2026-01-01T00:00:00.000Z', ...strange };
  const full = {
    name: 'full', shell: 'node', command: '1', env: [{ key: 'K', value: 'v', ...strange }], expect: { exitCode: 0, ...strange }, schedule,
    captures: [{ variable: 'v', pattern: '\\d', ...strange }], ssh: { host: 'h', ...strange }, ...strange,
  };
  const pipeline = { name: 'p', nodes: [{ id: 'a', kind: 'step', snippetId: 'full', ...strange }, { id: 'b', kind: 'gate' }], edges: [{ from: 'a', to: 'b', ...strange }], schedule, ...strange };
  writeSnippets([{ id: 'seen', ...full }]);
  saveSnippetsFromWindow([...readSnippets(), { id: 'full', ...full }]);
  saveGroupsFromWindow([{ id: 'g', name: 'g', snippetIds: ['full'], schedule, ...strange }]);
  savePipelinesFromWindow([{ id: 'p', ...pipeline }]);
  writeVariables([{ id: 'c', name: 'c', value: '', secret: true, computed: { snippetId: 'full', ...strange }, ...strange }]);
  writeWatchTriggers([{ id: 'w', path: 'C:\\x', snippetId: 'full', paramValues: { x: '1' }, ...strange }]);
  updateAppSettings((settings) => ({ ...settings, windowSize: { width: 800, height: 600 } }));
  importSnippets([full]);
  await addLibrary(`http://127.0.0.1:${(feed.address() as AddressInfo).port}/`);
  await tickScheduler(new Date(Date.now() + 24 * 3600 * 1000)); // tomorrow: everything is due
  await runUnattended(findSnippet('full')!, 'triggered', false);
  await refreshComputedVariable('c');
}, 20000);
afterAll(() => {
  feed.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('data files', () => {
  it('are the known ones, and no others', () => {
    expect(fs.readdirSync(dir).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.keys(EXPECTED))('%s holds exactly the known keys', (file) => {
    const keys = new Set(keyPaths(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))));
    expect([...keys].sort()).toEqual([...EXPECTED[file]].sort());
  });
});
