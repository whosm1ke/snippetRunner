// pipelineFlow.ts — between this app's saved pipeline (PipelineNode and
// PipelineEdge in @shared/types) and what @xyflow/react draws and drags
// (Node and Edge). Only the canvas needs to know the second shape.
import type { Node, Edge } from '@xyflow/react';
import type { PipelineNode, PipelineEdge } from '@shared/types';

/** Carries the whole step along, so nothing about it is lost on the way back. */
export type FlowNode = Node<PipelineNode, 'pipelineStep'>;

/** What a connection's label needs besides its condition. The label is an HTML overlay outside the SVG, so React Flow's own hit-testing never sees a click on it. */
type EdgeLabel = {
  /** "Build to Deploy: succeeds", for a screen reader. */
  name: string;
  onSelect: () => void;
  onRemove: () => void;
};

export type ConditionEdge = Edge<Pick<PipelineEdge, 'condition' | 'value'> & EdgeLabel, 'condition'>;

/** The size of a step on the canvas; flows.css's .pipeline-node fills it. */
export const NODE_WIDTH = 150;
export const NODE_HEIGHT = 48;
const SIZE = { width: NODE_WIDTH, height: NODE_HEIGHT };

export function toFlowNode(node: PipelineNode, selected: boolean, ariaLabel: string): FlowNode {
  return {
    id: node.id,
    type: 'pipelineStep',
    position: { x: node.x, y: node.y },
    selected,
    ariaLabel,
    data: node,
    ...SIZE,
    // React Flow compares its own measurement with this, not with width and
    // height. Left out, the first measurement counts as a change and comes
    // back through onNodesChange as a new node, which is measured again — a
    // loop in which no connection ever learns where its ends are.
    measured: SIZE,
  };
}

export function fromFlowNode({ data, position }: FlowNode): PipelineNode {
  return { ...data, x: position.x, y: position.y };
}

export function toFlowEdge(e: PipelineEdge, selected: boolean, label: EdgeLabel): ConditionEdge {
  return {
    id: e.id,
    type: 'condition',
    source: e.from,
    target: e.to,
    // Every step has one handle of each kind, but they have ids, and without
    // naming them here React Flow sometimes can't tell which one is meant
    // and draws nothing.
    sourceHandle: 'out',
    targetHandle: 'in',
    selected,
    ariaLabel: label.name,
    data: { condition: e.condition, value: e.value, ...label },
  };
}

export function fromFlowEdge(e: ConditionEdge): PipelineEdge {
  return { id: e.id, from: e.source, to: e.target, condition: e.data!.condition, value: e.data!.value };
}
