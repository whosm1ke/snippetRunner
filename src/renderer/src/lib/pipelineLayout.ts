// pipelineLayout.ts — auto-arranges a pipeline's nodes left-to-right via
// `dagre`, replacing the previous hand-rolled Kahn's-algorithm layered
// layout. Same one-click "fix a graph that's turned into a tangle" purpose
// (the editor's "Arrange"), but dagre's layout accounts for real
// edge routing/crossing-minimization instead of just bucketing nodes into
// topological layers on a fixed grid — a real graph-layout library instead
// of a from-scratch approximation of one.
import dagre from 'dagre';
import type { PipelineNode, PipelineEdge } from '@shared/types';
import { NODE_WIDTH, NODE_HEIGHT } from './pipelineFlow';

type Place = Pick<PipelineNode, 'x' | 'y'>;

const FIRST: Place = { x: 60, y: 60 };
const GAP = { x: 110, y: 32 }; // across: room for the label of a connection

/**
 * Where a newly added step goes: to the right of `after`, the one it most
 * likely follows, and below whatever is there already. With `beside` it goes
 * into the same column instead: steps added one after another and not
 * connected yet would otherwise stand in a row, and a connection from the
 * first to the third would run unseen behind the second.
 */
export function freeNodePosition(nodes: Place[], after: Place | undefined = nodes.at(-1), beside = false): Place {
  if (!after) return FIRST;
  const x = beside ? after.x : after.x + NODE_WIDTH + GAP.x;
  let { y } = after;
  const inTheWay = () => nodes.find((n) => Math.abs(n.x - x) < NODE_WIDTH + 20 && Math.abs(n.y - y) < NODE_HEIGHT + GAP.y / 2);
  for (let n = inTheWay(); n; n = inTheWay()) y = n.y + NODE_HEIGHT + GAP.y;
  return { x, y };
}

export function layoutPipelineNodes(nodes: PipelineNode[], edges: PipelineEdge[]): PipelineNode[] {
  if (nodes.length === 0) return nodes;
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 32, ranksep: 90, marginx: 24, marginy: 24 });
  g.setDefaultEdgeLabel(() => ({}));

  const ids = new Set(nodes.map((n) => n.id));
  nodes.forEach((n) => g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  // Only edges between nodes that actually exist in this working copy —
  // dagre throws on an edge referencing an unregistered node.
  edges.forEach((e) => {
    if (ids.has(e.from) && ids.has(e.to)) g.setEdge(e.from, e.to);
  });

  dagre.layout(g);

  // dagre reports each node's *center*; PipelineNode.x/y (like React Flow's
  // own Node.position) is top-left, so shift by half the box size back.
  return nodes.map((n) => {
    const pos = g.node(n.id);
    return pos ? { ...n, x: Math.round(pos.x - NODE_WIDTH / 2), y: Math.round(pos.y - NODE_HEIGHT / 2) } : n;
  });
}
