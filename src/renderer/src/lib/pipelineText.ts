// pipelineText.ts — the words for a pipeline's steps and connections. The
// canvas, the inspector and the results of a run all take them from here, so
// a step is called the same everywhere.
import type { EdgeCondition, PipelineEdge, PipelineNode } from '@shared/types';
import { SHELL_LABELS } from './utils';
import { savedPipelines } from '../store/usePipelinesStore';
import { state } from '../../modules/state';

export const NO_NAME = { snippet: '(untitled)', group: '(untitled group)', pipeline: '(untitled pipeline)' };

export interface NodeText {
  title: string;
  /** Second line: what kind of step it is, or what is wrong with it. */
  note: string;
  /** What it points at was deleted, so there is nothing to run. */
  broken: boolean;
  /** The emoji the user gave the snippet. */
  icon: string;
}

export function nodeText(node: PipelineNode): NodeText {
  const text = (title: string, note: string, icon: string | null = ''): NodeText => ({ title, note, broken: false, icon: icon ?? '' });
  const broken = (title: string): NodeText => ({ title, note: 'Nothing to run', broken: true, icon: '' });
  switch (node.kind) {
    case 'delay':
      return text(node.label || `Wait ${node.delaySeconds} s`, node.label ? `waits ${node.delaySeconds} s` : '');
    case 'gate':
      return text(node.label || 'Approval gate', 'asks you');
    case 'pipeline': {
      const target = savedPipelines().find((p) => p.id === node.subPipelineId);
      return target ? text(target.name || NO_NAME.pipeline, 'Sub-pipeline') : broken(node.label || 'Deleted pipeline');
    }
    case 'group': {
      const target = state.groups.find((g) => g.id === node.groupId);
      return target ? text(target.name || NO_NAME.group, 'Group') : broken(node.label || 'Deleted group');
    }
    default: {
      const snippet = state.snippets.find((s) => s.id === node.snippetId);
      return snippet ? text(snippet.name || NO_NAME.snippet, `${SHELL_LABELS[snippet.shell] || snippet.shell} · ${snippet.tag}`, snippet.icon) : broken('Deleted snippet');
    }
  }
}

/** Every choice, as the end of "Go on when the step …". */
export const CONDITIONS: { value: EdgeCondition; label: string }[] = [
  { value: 'success', label: 'succeeds' },
  { value: 'failure', label: 'fails' },
  { value: 'always', label: 'always' },
  { value: 'exitCode', label: 'exits with a code' },
  { value: 'outputContains', label: 'output contains' },
];

/** The same for one connection, with its value: the label on the canvas. */
export function conditionLabel({ condition, value }: Pick<PipelineEdge, 'condition' | 'value'>): string {
  switch (condition) {
    case 'failure':
      return 'fails';
    case 'always':
      return 'always';
    case 'exitCode':
      return `exits with ${value ?? 0}`;
    case 'outputContains':
      return `contains “${value ?? ''}”`;
    default:
      return 'succeeds';
  }
}

const RUNS_ON: Record<EdgeCondition, (value: PipelineEdge['value']) => string> = {
  success: () => 'runs on success',
  failure: () => 'runs on failure',
  always: () => 'runs either way',
  exitCode: (value) => `runs on exit ${value ?? 0}`,
  outputContains: (value) => `runs if the output contains “${value ?? ''}”`,
};

/** What a step that hasn't started waits for, given the connections that lead to it. */
export function waitsFor(node: PipelineNode, incoming: PipelineEdge[]): string {
  const texts = new Set(incoming.map((e) => RUNS_ON[e.condition](e.value)));
  if (texts.size === 0) return 'waiting';
  if (texts.size === 1) return [...texts][0];
  return node.joinMode === 'all' ? 'runs when every link is met' : 'runs when any link is met';
}

function names(nodes: PipelineNode[]): string {
  const titles = nodes.map((n) => nodeText(n).title);
  return titles.length < 2 ? titles.join() : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;
}

export const NOT_NEEDED = 'not needed';

/** Why a step never started, once the run is over. `ended` says how the steps that did start ended. */
export function whyNotRun(incoming: PipelineEdge[], ended: Map<string, 'ok' | 'error' | 'skipped'>): string {
  if (incoming.every((e) => e.condition === 'failure')) return NOT_NEEDED;
  if (incoming.some((e) => ended.get(e.from) === 'error')) return 'not run, the step before it failed';
  return incoming.some((e) => ended.get(e.from) !== 'ok') ? 'not run, the step before it didn’t run' : NOT_NEEDED;
}

/** Under an approval gate's question: which steps follow each answer. */
export function gateText(onContinue: PipelineNode[], onAbort: PipelineNode[]): string {
  if (onContinue.length + onAbort.length === 0) return 'The pipeline is paused. No step comes after this one.';
  const follows = onContinue.length ? `Continue goes on to ${names(onContinue)}.` : 'No step follows if you continue.';
  const otherwise = onAbort.length ? `Abort goes on to ${names(onAbort)}.` : 'Abort ends it here.';
  return `The pipeline is paused. ${follows} ${otherwise}`;
}

/** For the question before the editor is closed: what would be lost. */
export function unsavedPipelineText({ isNew, name, nodes, edges }: { isNew: boolean; name: string; nodes: PipelineNode[]; edges: PipelineEdge[] }): string {
  const called = name.trim() ? `“${name.trim()}”` : 'This pipeline';
  if (!isNew) return `${called} has changes that are not saved yet.`;
  if (nodes.length === 0) return `${called} is not saved yet.`;
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
  const parts = [count(nodes.length, 'step'), edges.length > 0 && count(edges.length, 'connection')].filter(Boolean);
  return `${called} has ${parts.join(' and ')} that ${nodes.length + edges.length === 1 ? 'is' : 'are'} not saved yet.`;
}
