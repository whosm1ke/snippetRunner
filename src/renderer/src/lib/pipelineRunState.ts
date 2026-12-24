// pipelineRunState.ts — how the latest run went, step by step, for the
// canvas of an open pipeline editor. lib/pipelineEngine.ts writes it; the
// rows of the results are in store/useBatchStore.ts.
import { create } from 'zustand';
import type { RunState } from '../components/shared/StateIcon';

interface PipelineRunState {
  nodes: Record<string, RunState>;
  /** For each connection the run came to: whether it was followed. */
  edges: Record<string, boolean>;
}

const EMPTY: PipelineRunState = { nodes: {}, edges: {} };
const useStore = create<PipelineRunState>(() => EMPTY);

export function useNodeRunState(nodeId: string): RunState | undefined {
  return useStore((s) => s.nodes[nodeId]);
}
export function useEdgeFollowed(edgeId: string): boolean | undefined {
  return useStore((s) => s.edges[edgeId]);
}

export function setNodeRunState(nodeId: string, state: RunState): void {
  useStore.setState((s) => ({ nodes: { ...s.nodes, [nodeId]: state } }));
}
export function setEdgeFollowed(edgeId: string, followed: boolean): void {
  useStore.setState((s) => ({ edges: { ...s.edges, [edgeId]: followed } }));
}
export function clearRunState(): void {
  useStore.setState(EMPTY);
}
