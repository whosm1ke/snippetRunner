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
let state: typeof import('../../modules/state').state;
beforeAll(async () => {
  vi.stubGlobal('window', { electronAPI: api });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] });
  ({ runPipelineGraph } = await import('./pipelineEngine'));
  ({ state } = await import('../../modules/state'));
});
beforeEach(() => { api.runCommand.mockClear(); });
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
});
