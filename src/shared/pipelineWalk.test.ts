import { describe, expect, it } from 'vitest';
import { PipelineSchema, type PipelineEdge, type PipelineNode } from './types';
import { sleep, walkPipeline, type NodeOutcome } from './pipelineWalk';

function graph(ids: string[], links: [string, string][]): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  return PipelineSchema.parse({
    nodes: ids.map((id) => ({ id, kind: 'step', snippetId: `snippet-${id}` })),
    edges: links.map(([from, to]) => ({ id: `${from}-${to}`, from, to, condition: 'success' })),
  });
}
const ok: NodeOutcome = { kind: 'ran', result: { code: 0, stdout: '', stderr: '' } };

describe('walkPipeline — maxConcurrency', () => {
  it('never runs more nodes at once than allowed, also when a finished node starts the next one', async () => {
    const { nodes, edges } = graph(['a', 'b', 'c', 'd'], [['a', 'c'], ['a', 'd']]);
    for (const limit of [1, 2]) {
      let active = 0;
      let peak = 0;
      let ran = 0;
      await walkPipeline(nodes, edges, {
        maxConcurrency: limit,
        runNode: async () => {
          active++;
          ran++;
          peak = Math.max(peak, active);
          await sleep(5);
          active--;
          return ok;
        },
      });
      expect(peak).toBe(limit);
      expect(ran).toBe(4);
    }
  });
});

describe('walkPipeline — skipped nodes', () => {
  it('a skipped step is a dead end: nothing after it runs', async () => {
    const { nodes, edges } = graph(['tests', 'deploy'], [['tests', 'deploy']]);
    const ran: string[] = [];
    await walkPipeline(nodes, edges, {
      runNode: async (node) => {
        if (node.id === 'tests') return { kind: 'skipped' };
        ran.push(node.id);
        return ok;
      },
    });
    expect(ran).toEqual([]);
  });
});
