// pipelineEngine.ts — runs a pipeline in the window: @shared/pipelineWalk.ts
// decides which step is next, this file knows how to run one of each kind
// and shows it — a row in the results (store/useBatchStore.ts) and a state
// on the canvas (lib/pipelineRunState.ts). main/pipelineRunner.ts is its twin
// for scheduled runs: the same walker, without a window or anyone to ask.
import type { Pipeline, PipelineNode, PipelineEdge, Snippet, RunResult } from '@shared/types';
import { edgeSatisfied, walkPipeline, withRetries, sleep, type NodeOutcome, type WalkStats } from '@shared/pipelineWalk';
import { errorText } from './errors';
import { gateText, nodeText, waitsFor, whyNotRun } from './pipelineText';
import { clearRunState, setEdgeFollowed, setNodeRunState } from './pipelineRunState';
import { addRow, askAtGate, finishRun, runInRow, runOne, setRowEnded, setRowNotRun, setRowRunning, setRowSkipped, startPipelineRun } from '../store/useBatchStore';
import { state } from '../../modules/state';

/** Whether running this graph would do anything: at least one node other than a step whose snippet has been deleted. */
export function hasRunnableNodes(nodes: PipelineNode[]): boolean {
  return nodes.some((n) => n.kind !== 'step' || state.snippets.some((s) => s.id === n.snippetId));
}

/** The steps as the results list them: each after everything that leads to it, a branch kept together. */
export function runOrder(nodes: PipelineNode[], edges: PipelineEdge[]): PipelineNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const placed = new Set<string>();
  const order: PipelineNode[] = [];
  function place(node: PipelineNode): void {
    if (placed.has(node.id)) return;
    placed.add(node.id);
    const next = edges.filter((e) => e.from === node.id).map((e) => byId.get(e.to));
    next.reverse().forEach((n) => n && place(n));
    order.unshift(node); // everything after it is in place already
  }
  const first = nodes.filter((n) => !edges.some((e) => e.to === n.id && byId.has(e.from)));
  [...first].reverse().forEach(place);
  nodes.forEach(place); // only a graph that loops has any left
  return order;
}

const ran = (code: number, stderr = ''): NodeOutcome => ({ kind: 'ran', result: { code, stdout: '', stderr } });
const SKIPPED: NodeOutcome = { kind: 'skipped' };
const APPROVED: RunResult = { code: 0, stdout: '', stderr: '' };
const ABORTED: RunResult = { code: 1, stdout: '', stderr: 'Aborted by user.' };

/** What a sub-pipeline shares with the pipeline it is a step of. */
interface Parent {
  rowId: string;
  /** Pipelines already running further up. The editor doesn't let one contain itself; this is for a file edited by hand. */
  pipelineIds: Set<string>;
}

/** What the history says next to the name of each snippet: the pipeline the user started, also for steps of a sub-pipeline. */
type StartedBy = string;

interface Graph {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  maxConcurrency?: number;
}

async function runGraph({ nodes, edges, maxConcurrency }: Graph, values: Record<string, string>, startedBy: StartedBy, parent: Parent | null): Promise<WalkStats> {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const incoming = (node: PipelineNode) => edges.filter((e) => e.to === node.id && nodeById.has(e.from));
  const rowIds = new Map<string, string>();
  for (const node of runOrder(nodes, edges)) {
    const { title, icon } = nodeText(node);
    rowIds.set(node.id, addRow({ name: title, icon, note: waitsFor(node, incoming(node)), parentId: parent?.rowId }));
  }
  const reached = new Set<string>();
  const ended = new Map<string, 'ok' | 'error' | 'skipped'>();

  function skip(rowId: string, reason: string): NodeOutcome {
    setRowSkipped(rowId, reason);
    return SKIPPED;
  }

  async function runDelay(node: PipelineNode, rowId: string): Promise<NodeOutcome> {
    setRowRunning(rowId);
    await sleep(node.delaySeconds * 1000);
    setRowEnded(rowId, true);
    return ran(0);
  }

  async function runGate(node: PipelineNode, rowId: string): Promise<NodeOutcome> {
    const after = (answer: RunResult) => edges.filter((e) => e.from === node.id && edgeSatisfied(e, answer)).flatMap((e) => nodeById.get(e.to) ?? []);
    setNodeRunState(node.id, 'waiting');
    const approved = await askAtGate(rowId, gateText(after(APPROVED), after(ABORTED)));
    return { kind: 'ran', result: approved ? APPROVED : ABORTED };
  }

  async function runSubPipeline(node: PipelineNode, rowId: string): Promise<NodeOutcome> {
    let saved: Pipeline[];
    try {
      saved = await window.electronAPI.getPipelines();
    } catch (err) {
      return skip(rowId, `Your pipelines could not be read: ${errorText(err)}`);
    }
    const sub = saved.find((p) => p.id === node.subPipelineId);
    if (!sub) return skip(rowId, 'This pipeline no longer exists. Pick another one for this step.');
    if (parent?.pipelineIds.has(sub.id)) return skip(rowId, 'This pipeline is already running further up, so it would never end.');
    setRowRunning(rowId);
    const stats = hasRunnableNodes(sub.nodes) ? await runGraph(sub, values, startedBy, { rowId, pipelineIds: new Set(parent?.pipelineIds).add(sub.id) }) : null;
    // Nothing ran, so there is no success to report — calling it one would
    // let "on success" steps (a deploy, say) go ahead on the strength of it.
    if (!stats?.ran) return skip(rowId, 'None of its steps could run.');
    setRowEnded(rowId, stats.success);
    return ran(stats.success ? 0 : 1);
  }

  /** One by one, like a group's scheduled run (main/groupRunner.ts). It succeeds if every member that could run did. */
  async function runGroup(node: PipelineNode, rowId: string): Promise<NodeOutcome> {
    const group = state.groups.find((g) => g.id === node.groupId);
    if (!group) return skip(rowId, 'This group no longer exists. Pick another one for this step.');
    const members = group.snippetIds.map((id) => state.snippets.find((s) => s.id === id)).filter((s): s is Snippet => Boolean(s));
    if (members.length === 0) return skip(rowId, 'This group has no snippets left to run.');
    setRowRunning(rowId);
    const rows = members.map((snippet) => ({ snippet, id: addRow({ name: snippet.name, icon: snippet.icon, parentId: rowId }) }));
    const codes: number[] = [];
    for (const { snippet, id } of rows) {
      // eslint-disable-next-line no-await-in-loop
      const result = await runInRow(id, snippet, values, (resolved) => runOne(resolved, startedBy));
      if (result) codes.push(result.code);
    }
    if (codes.length === 0) return skip(rowId, 'None of its snippets could run.');
    const success = codes.every((code) => code === 0);
    setRowEnded(rowId, success);
    return ran(success ? 0 : 1);
  }

  async function runStep(node: PipelineNode, rowId: string): Promise<NodeOutcome> {
    const snippet = state.snippets.find((s) => s.id === node.snippetId);
    // A dead end, not dropped from the graph: without it, the steps after it
    // would have nothing before them and start right away — a "roll back if
    // the tests fail" running because the tests were deleted.
    if (!snippet) return skip(rowId, 'Its snippet was deleted. Pick another one for this step, or remove the step.');
    const withStepRetries = (resolved: Snippet) => withRetries(() => runOne(resolved, startedBy), (r) => r.code === 0, node.retries, node.retryDelaySeconds);
    const result = await runInRow(rowId, snippet, values, withStepRetries);
    return result ? { kind: 'ran', result } : SKIPPED;
  }

  const RUN = { step: runStep, delay: runDelay, gate: runGate, pipeline: runSubPipeline, group: runGroup };

  async function runNode(node: PipelineNode): Promise<NodeOutcome> {
    reached.add(node.id);
    setNodeRunState(node.id, 'running');
    const outcome = await RUN[node.kind](node, rowIds.get(node.id)!);
    const how = outcome.kind === 'skipped' ? 'skipped' : outcome.result.code === 0 ? 'ok' : 'error';
    ended.set(node.id, how);
    setNodeRunState(node.id, how);
    return outcome;
  }

  try {
    return await walkPipeline(nodes, edges, { runNode, maxConcurrency, onEdgeWalked: setEdgeFollowed });
  } finally {
    for (const node of nodes) {
      if (reached.has(node.id)) continue;
      setRowNotRun(rowIds.get(node.id)!, whyNotRun(incoming(node), ended));
    }
  }
}

/**
 * Runs a pipeline — a saved one, or the editor's working copy — with a live
 * row per step. `values` holds what the user typed for its {{placeholders}},
 * asked once before the start; what a step captures from its output is added
 * for the steps after it, sub-pipelines included. Returns null if there is
 * nothing left in it to run.
 */
export async function runPipelineGraph(graph: Graph, title: string, values: Record<string, string> = {}): Promise<WalkStats | null> {
  if (!hasRunnableNodes(graph.nodes)) return null;
  startPipelineRun(title);
  clearRunState();
  try {
    return await runGraph(graph, { ...values }, `in pipeline ${title}`, null);
  } finally {
    finishRun(); // whatever happened, the results must become closable again
  }
}
