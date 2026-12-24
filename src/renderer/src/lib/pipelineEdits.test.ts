import { describe, expect, it } from 'vitest';
import type { PipelineEdge, PipelineNode } from '@shared/types';
import { copyOfStep, withoutStep } from './pipelineEdits';

const node = (id: string) => ({ id, kind: 'step', x: 10, y: 20 }) as PipelineNode;
const edge = (from: string, to: string) => ({ id: from + to, from, to }) as PipelineEdge;

describe('editing a pipeline', () => {
  it('takes a step out together with its connections, and nothing else', () => {
    const rest = withoutStep({ nodes: ['a', 'b', 'c'].map(node), edges: [edge('a', 'b'), edge('b', 'c'), edge('a', 'c')] }, 'b');
    expect(rest.nodes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(rest.edges.map((e) => e.id)).toEqual(['ac']);
  });

  it('copies a step under an id of its own, beside the original', () => {
    const copy = copyOfStep(node('a'));
    expect(copy.id).not.toBe('a');
    expect(copy).toMatchObject({ kind: 'step', x: 40, y: 50 });
  });
});
