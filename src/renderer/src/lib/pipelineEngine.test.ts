import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pipeline, PipelineEdge, PipelineNode, Snippet } from '@shared/types';

vi.mock('./toast', () => ({ showToast: vi.fn(), dismissToast: vi.fn() })); // the real one draws into the page

const api = {
  runCommand: vi.fn(async ({ command }: { command: string }) => ({ code: 0, stdout: `out ${command}`, stderr: '' })),
  getPipelines: vi.fn(async (): Promise<Pipeline[]> => []),
  getVariables: vi.fn(async () => []),
  saveVariables: vi.fn(async (v: unknown) => v),
  extractCaptures: vi.fn(async () => [{ name: 'id', value: 'Z9' }]),
};
const snip = (id: string, o: Partial<Snippet> = {}): Snippet => ({ id, name: id, tag: 't', command: id, steps: null, captures: null, env: null, cwd: null, stdin: null, runCount: 0, ...o }) as Snippet;
const node = (id: string, o: Partial<PipelineNode>): PipelineNode => ({ id, kind: 'step', snippetId: '', subPipelineId: '', groupId: '', delaySeconds: 1, label: '', retries: 0, retryDelaySeconds: 0, joinMode: 'any', x: 0, y: 0, ...o });
const edge = (from: string, to: string, condition: PipelineEdge['condition'] = 'success'): PipelineEdge => ({ id: from + to, from, to, condition, value: null });

let runPipelineGraph: typeof import('./pipelineEngine').runPipelineGraph;
let runOrder: typeof import('./pipelineEngine').runOrder;
let text: typeof import('./pipelineText');
let batch: typeof import('../store/useBatchStore');
let state: typeof import('../../modules/state').state;
beforeAll(async () => {
  vi.stubGlobal('window', { electronAPI: api });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] });
  ({ runPipelineGraph, runOrder } = await import('./pipelineEngine'));
  text = await import('./pipelineText');
  batch = await import('../store/useBatchStore');
  ({ state } = await import('../../modules/state'));
});
beforeEach(() => { api.runCommand.mockClear(); });
/** The rows of the results as "name: note", from the store they are drawn from. */
const rows = () => batch.batchRows().map((r) => `${r.parentId ? '  ' : ''}${r.name}: ${r.note.replace(/[\d.]+ s$/, 'N s')}`);
const commands = () => api.runCommand.mock.calls.map(([payload]) => payload.command);

describe('runPipelineGraph', () => {
  it('starts nothing after a step whose snippet was deleted', async () => {
    state.snippets.splice(0, Infinity, snip('deploy'), snip('rollback'), snip('other'));
    const nodes = [node('t', { snippetId: 'tests-deleted' }), node('d', { snippetId: 'deploy' }), node('r', { snippetId: 'rollback' }), node('o', { snippetId: 'other' })];
    await runPipelineGraph({ nodes, edges: [edge('t', 'd'), edge('t', 'r', 'failure')] }, 'P');
    expect(commands()).toEqual(['other']);
  });
  it('does not take a sub-pipeline in which nothing ran for a success', async () => {
    state.snippets.splice(0, Infinity, snip('ask', { command: 'ping {{host}}' }), snip('deploy'));
    api.getPipelines.mockResolvedValue([{ id: 'sub', name: 'Sub', nodes: [node('a', { snippetId: 'ask' })], edges: [] } as unknown as Pipeline]);
    await runPipelineGraph({ nodes: [node('s', { kind: 'pipeline', subPipelineId: 'sub' }), node('d', { snippetId: 'deploy' })], edges: [edge('s', 'd')] }, 'P');
    expect(commands()).toEqual([]);
  });
  it('hands a captured value on to the steps after it', async () => {
    state.snippets.splice(0, Infinity, snip('make', { captures: [{ variable: 'id', pattern: '.*' }] }), snip('use', { command: 'use {{id}}' }));
    await runPipelineGraph({ nodes: [node('m', { snippetId: 'make' }), node('u', { snippetId: 'use' })], edges: [edge('m', 'u')] }, 'P', { id: 'typed' });
    expect(commands()).toEqual(['make', 'use Z9']);
  });
  it('says of a step it never came to whether it was needed', async () => {
    state.snippets.splice(0, Infinity, snip('build'), snip('deploy'), snip('rollback'));
    api.runCommand.mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' }).mockResolvedValueOnce({ code: 3, stdout: '', stderr: 'no' });
    const nodes = [node('b', { snippetId: 'build' }), node('r', { snippetId: 'rollback' }), node('d', { snippetId: 'deploy' }), node('x', { snippetId: 'gone' })];
    await runPipelineGraph({ nodes, edges: [edge('b', 'r', 'failure'), edge('b', 'd'), edge('d', 'x')] }, 'P');
    expect(rows()).toEqual(['build: N s', 'rollback: not needed', 'deploy: exit 3 · N s', 'Deleted snippet: not run, the step before it failed']);
    expect(batch.isBatchRunning()).toBe(false);
  });
  it('lists the snippets of a group under it', async () => {
    state.snippets.splice(0, Infinity, snip('one'), snip('two', { command: 'two {{x}}' }));
    state.groups = [{ id: 'g', name: 'Both', snippetIds: ['one', 'two', 'gone'] }] as never;
    await runPipelineGraph({ nodes: [node('n', { kind: 'group', groupId: 'g' })], edges: [] }, 'P');
    expect(rows()).toEqual(['Both: N s', '  one: N s', '  two: skipped']);
  });
  it('goes on from a gate the way it was answered', async () => {
    state.snippets.splice(0, Infinity, snip('deploy'), snip('tidy'));
    const run = runPipelineGraph({ nodes: [node('g', { kind: 'gate', label: 'Deploy?' }), node('d', { snippetId: 'deploy' }), node('t', { snippetId: 'tidy' })], edges: [edge('g', 'd'), edge('g', 't', 'failure')] }, 'P');
    await vi.waitFor(() => expect(batch.batchRows()[0].status).toBe('gate'));
    expect(batch.batchRows()[0].text).toBe('The pipeline is paused. Continue goes on to deploy. Abort goes on to tidy.');
    batch.resolveGate(batch.batchRows()[0].id, false);
    await run;
    expect(commands()).toEqual(['tidy']);
  });
});

describe('runOrder', () => {
  const order = (ids: string, ...links: string[]) => runOrder([...ids].map((id) => node(id, {})), links.map((l) => edge(l[0], l[1]))).map((n) => n.id).join('');
  it('puts a step after everything that leads to it, and keeps a branch together', () => {
    expect(order('gcwab', 'gw', 'gc', 'wa', 'ab')).toBe('gwabc');
    expect(order('dcba', 'ab', 'ac', 'bd', 'cd')).toBe('abcd');
  });
  it('leaves nothing out', () => {
    expect(order('abc')).toBe('abc');
    expect(order('ab', 'ab', 'ba')).toHaveLength(2); // a loop, which only a file edited by hand can hold
  });
});

describe('what a step waits for', () => {
  const waits = (joinMode: 'any' | 'all', ...conditions: PipelineEdge['condition'][]) => text.waitsFor(node('n', { joinMode }), conditions.map((c) => edge('a', 'n', c)));
  it('names the condition when there is one', () => {
    expect(waits('any')).toBe('waiting');
    expect(waits('any', 'failure')).toBe('runs on failure');
    expect(waits('all', 'success', 'success')).toBe('runs on success');
  });
  it('says how several are combined', () => {
    expect(waits('any', 'success', 'failure')).toBe('runs when any link is met');
    expect(waits('all', 'success', 'always')).toBe('runs when every link is met');
  });
});
