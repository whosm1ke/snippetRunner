// Scheduled pipelines, run for real with tiny Node.js snippets.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runScheduledPipeline } from './pipelineRunner';
import { sanitizePipeline, writePipelines } from './storage/pipelines';
import { readSnippets, writeSnippets } from './storage/snippets';
import { readVariables, writeVariables } from './storage/variables';
import { readHistory } from './storage/history';

const dir = app.getPath('userData');
const out = path.join(dir, 'out.txt');
const written = (): string => (fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '');
const append = (text: string): string => `require('fs').appendFileSync(${JSON.stringify(out)}, ${JSON.stringify(text)})`;
const pipeline = (ids: string[], links: [string, string, string?][]) =>
  sanitizePipeline({
    id: 'p',
    name: 'P',
    nodes: ids.map((id) => ({ id, kind: 'step', snippetId: id })),
    edges: links.map(([from, to, condition]) => ({ from, to, condition: condition ?? 'success' })),
  });

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('runScheduledPipeline', () => {
  it('does not run the steps behind a deleted snippet, on any condition', async () => {
    writeSnippets([
      { id: 'deploy', name: 'deploy', shell: 'node', command: append('DEPLOY') },
      { id: 'rollback', name: 'rollback', shell: 'node', command: append('ROLLBACK') },
    ]);
    await runScheduledPipeline(pipeline(['tests', 'deploy', 'rollback'], [['tests', 'deploy'], ['tests', 'rollback', 'failure']]));
    expect(written()).toBe('');
  });

  it('hands a value captured by one step to the next one', async () => {
    writeVariables([{ id: 'v', name: 'cid', value: 'OLD' }]);
    writeSnippets([
      { id: 'make', name: 'make', shell: 'node', command: "process.stdout.write('id: NEW')", captures: [{ variable: 'cid', pattern: 'id: (\\w+)' }] },
      { id: 'use', name: 'use', shell: 'node', command: append('{{cid}}') },
    ]);
    await runScheduledPipeline(pipeline(['make', 'use'], [['make', 'use']]));
    expect(written()).toBe('NEW');
    expect(readVariables()[0].value).toBe('NEW');
  });

  it('a sub-pipeline in which nothing ran is skipped, not a success for the steps after it', async () => {
    writeSnippets([
      { id: 'needs', name: 'needs', shell: 'node', command: '{{nowhere}}' },
      { id: 'deploy', name: 'deploy', shell: 'node', command: append('DEPLOY') },
      { id: 'ok', name: 'ok', shell: 'node', command: append('OK ') },
    ]);
    const sub = (id: string, snippetId: string) => ({ id, name: id, nodes: [{ id: 'n', kind: 'step', snippetId }] });
    writePipelines([sub('nothing', 'needs'), sub('something', 'ok')]);
    const parent = (subPipelineId: string) =>
      sanitizePipeline({
        id: 'p',
        name: 'P',
        nodes: [{ id: 'sub', kind: 'pipeline', subPipelineId }, { id: 'after', kind: 'step', snippetId: 'deploy' }],
        edges: [{ from: 'sub', to: 'after', condition: 'always' }],
      });
    await runScheduledPipeline(parent('nothing'));
    expect(written()).toBe('');
    await runScheduledPipeline(parent('something'));
    expect(written()).toBe('OK DEPLOY');
  });

  it('counts runs without overwriting what was saved while it was running', async () => {
    writeSnippets([{ id: 'slow', name: 'slow', shell: 'node', command: 'setTimeout(() => {}, 400)' }]);
    const run = runScheduledPipeline(pipeline(['slow'], []));
    writeSnippets([...readSnippets(), { id: 'new', name: 'added meanwhile', command: 'x' }]);
    await run;
    expect(readSnippets().map((s) => [s.name, s.runCount])).toEqual([['slow', 1], ['added meanwhile', 0]]);
    expect(readHistory()[0].exitCode).toBe(0);
  });
});
