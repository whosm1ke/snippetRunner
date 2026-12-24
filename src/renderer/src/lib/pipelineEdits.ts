// pipelineEdits.ts — what the inspector and the right-click menu of the
// canvas both do to a pipeline that is being edited.
import type { PipelineEdge, PipelineNode } from '@shared/types';
import { newId } from './utils';

interface Graph {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
}

/** The rest of the pipeline, without this step and the connections it had. */
export function withoutStep({ nodes, edges }: Graph, id: string): Graph {
  return { nodes: nodes.filter((n) => n.id !== id), edges: edges.filter((e) => e.from !== id && e.to !== id) };
}

/** A second one of a snippet or a group makes sense; of a delay, a gate or a sub-pipeline there is hardly anything to copy. */
export function canDuplicate(node: PipelineNode): boolean {
  return node.kind === 'step' || node.kind === 'group';
}

/** Without its connections, and a little aside, so it doesn't lie exactly on the original. */
export function copyOfStep(node: PipelineNode): PipelineNode {
  return { ...node, id: newId('node'), x: node.x + 30, y: node.y + 30 };
}
