// PipelineInspector.tsx — the panel beside the canvas: the settings of the
// selected step or connection.
import { Pencil, Copy, Share2 } from 'lucide-react';
import type { Pipeline, PipelineNode, PipelineEdge, EdgeCondition, JoinMode, Snippet, Group } from '@shared/types';
import { snippetIcon, newId, SHELL_LABELS, pipelineConditionLabel, pipelineNodeDisplayName, pipelineReferenceCreatesCycle, tryCreatePipelineEdge } from '../../../lib/utils';
import { showToast } from '../../../lib/toast';
import { ThemedSelect } from '../../shared/ThemedSelect';
import { snippetPickerItems, type PickerItem } from '../../shared/SnippetPicker';
import type { Selection } from './PipelineCanvas';
import { openModal } from '../../../store/useEditorStore';
import { openGroupEditor } from '../../../store/useGroupsStore';
import { state } from '../../../../modules/state';

const JOIN_MODE_OPTIONS: [JoinMode, string][] = [
  ['any', 'Any incoming link (OR)'],
  ['all', 'Every incoming link (AND)'],
];

const CONDITION_OPTIONS: [EdgeCondition, string][] = [
  ['success', 'Succeeds (exit code 0)'],
  ['failure', 'Fails (non-zero exit code)'],
  ['always', 'Either way'],
  ['exitCode', 'Exits with a specific code'],
  ['outputContains', 'Output contains text'],
];

export function PipelineInspector({
  selection,
  nodes,
  edges,
  pipelines,
  editingId,
  setNodes,
  setEdges,
  setSelection,
  openPicker,
}: {
  selection: Selection;
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  pipelines: Pipeline[];
  editingId: string | null;
  setNodes: (n: PipelineNode[]) => void;
  setEdges: (e: PipelineEdge[]) => void;
  setSelection: (s: Selection) => void;
  openPicker: (anchor: HTMLElement, items: PickerItem[], emptyLabel: string, onPick: (id: string) => void) => void;
}) {
  if (!selection || selection.type === 'nodes') return null; // several steps selected: nothing here applies to all of them
  const snippets = state.snippets as Snippet[];
  const groups = state.groups as Group[];

  function removeNode(nodeId: string) {
    setNodes(nodes.filter((n) => n.id !== nodeId));
    setEdges(edges.filter((e) => e.from !== nodeId && e.to !== nodeId));
    setSelection(null);
  }
  function removeEdge(edgeId: string) {
    setEdges(edges.filter((e) => e.id !== edgeId));
    setSelection(null);
  }
  function updateNode(nodeId: string, patch: Partial<PipelineNode>) {
    setNodes(nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)));
  }
  /** Copies a step's own config (never its connections — a duplicate starts unconnected, same as adding a brand-new step) at a small offset so it doesn't sit exactly on top of the original. */
  function duplicateNode(node: PipelineNode) {
    const copy: PipelineNode = { ...node, id: newId('node'), x: node.x + 30, y: node.y + 30 };
    setNodes([...nodes, copy]);
    setSelection({ type: 'node', id: copy.id });
  }
  /** The explicit, precision-drag-free way to connect two steps — see tryCreatePipelineEdge's own header comment on why this exists alongside dragging a connection on the canvas. */
  function connectFrom(node: PipelineNode) {
    const targets: PickerItem[] = nodes
      .filter((n) => n.id !== node.id)
      .map((n) => ({ id: n.id, label: <>{pipelineNodeDisplayName(n, snippets, pipelines, groups)}</>, filterText: pipelineNodeDisplayName(n, snippets, pipelines, groups).toLowerCase() }));
    return (anchor: HTMLElement) =>
      openPicker(anchor, targets, 'No other steps to connect to yet', (targetId) => {
        const result = tryCreatePipelineEdge(edges, node.id, targetId);
        if (!result.ok) {
          showToast(result.error, 'error');
          return;
        }
        setEdges([...edges, result.edge]);
        setSelection({ type: 'edge', id: result.edge.id });
      });
  }

  if (selection.type === 'node') {
    const node = nodes.find((n) => n.id === selection.id);
    if (!node) return null;
    const outgoing = edges.filter((e) => e.from === node.id);
    const hasIncoming = edges.some((e) => e.to === node.id);

    const commonFooter = (
      <>
        {hasIncoming && (
          <>
            <label className="field-label">When more than one link points here</label>
            <ThemedSelect value={node.joinMode} options={JOIN_MODE_OPTIONS.map(([value, label]) => ({ value, label }))} onChange={(joinMode) => updateNode(node.id, { joinMode })} />
          </>
        )}
        <button type="button" className="btn btn-small" onClick={(e) => connectFrom(node)(e.currentTarget)}>
          <Share2 size={12} />
          <span>Connect to…</span>
        </button>
        <button type="button" className="btn btn-small btn-danger" onClick={() => removeNode(node.id)}>
          Delete step
        </button>
        {outgoing.length > 0 && (
          <>
            <div className="pipeline-inspector-subtitle">Connects to</div>
            {outgoing.map((edge) => {
              const targetNode = nodes.find((n) => n.id === edge.to);
              return (
                <button type="button" key={edge.id} className="pipeline-inspector-edge-row" onClick={() => setSelection({ type: 'edge', id: edge.id })}>
                  {pipelineConditionLabel(edge)} → {targetNode ? pipelineNodeDisplayName(targetNode, snippets, pipelines, groups) : '?'}
                </button>
              );
            })}
          </>
        )}
      </>
    );

    if (node.kind === 'step') {
      const snippet = snippets.find((s) => s.id === node.snippetId);
      return (
        <div className="pipeline-inspector no-scrollbar">
          <div className="pipeline-inspector-title">Step</div>
          <div className="pipeline-inspector-name" title={snippet?.name}>{snippet ? `${snippetIcon(snippet)} ${snippet.name}` : '⚠ (deleted snippet)'}</div>
          {snippet && (
            <div className="pipeline-inspector-meta">
              {SHELL_LABELS[snippet.shell] || snippet.shell} · {snippet.tag}
            </div>
          )}
          <button
            type="button"
            className="btn btn-small"
            onClick={(e) =>
              openPicker(e.currentTarget, snippetPickerItems(state.snippets as Snippet[]), 'No snippets yet', (newSnippetId) => updateNode(node.id, { snippetId: newSnippetId }))
            }
          >
            Change step…
          </button>
          {snippet && (
            <button type="button" className="btn btn-small" onClick={() => openModal(snippet)}>
              <Pencil size={12} />
              <span>Edit snippet…</span>
            </button>
          )}
          <button type="button" className="btn btn-small" onClick={() => duplicateNode(node)}>
            <Copy size={12} />
            <span>Duplicate step</span>
          </button>
          <label className="field-label">Retries on failure</label>
          <div className="schedule-field-row">
            <input type="number" className="field-input" min={0} max={10} value={node.retries} onChange={(e) => updateNode(node.id, { retries: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
            <span className="field-hint">extra attempts</span>
          </div>
          {node.retries > 0 && (
            <div className="schedule-field-row">
              <input type="number" className="field-input" min={0} value={node.retryDelaySeconds} onChange={(e) => updateNode(node.id, { retryDelaySeconds: Math.max(0, Number(e.target.value) || 0) })} />
              <span className="field-hint">seconds between attempts</span>
            </div>
          )}
          {commonFooter}
        </div>
      );
    }

    if (node.kind === 'delay') {
      return (
        <div className="pipeline-inspector no-scrollbar">
          <div className="pipeline-inspector-title">Delay</div>
          <label className="field-label">Caption (optional)</label>
          <input type="text" className="field-input" placeholder={`Wait ${node.delaySeconds}s`} value={node.label} onChange={(e) => updateNode(node.id, { label: e.target.value })} />
          <label className="field-label">Wait</label>
          <div className="schedule-field-row">
            <input type="number" className="field-input" min={1} value={node.delaySeconds} onChange={(e) => updateNode(node.id, { delaySeconds: Math.max(1, Number(e.target.value) || 1) })} />
            <span className="field-hint">seconds</span>
          </div>
          {commonFooter}
        </div>
      );
    }

    if (node.kind === 'gate') {
      return (
        <div className="pipeline-inspector no-scrollbar">
          <div className="pipeline-inspector-title">Approval gate</div>
          <p className="field-hint">Pauses an interactive run for a manual Continue/Abort. Auto-skipped (treated as not approved) on a scheduled run — there's nowhere to ask.</p>
          <label className="field-label">Prompt</label>
          <input type="text" className="field-input" placeholder="Approve deploy?" value={node.label} onChange={(e) => updateNode(node.id, { label: e.target.value })} />
          {commonFooter}
        </div>
      );
    }

    if (node.kind === 'pipeline') {
      const target = pipelines.find((p) => p.id === node.subPipelineId);
      const candidateIds = pipelines.filter((p) => p.id !== editingId && !pipelineReferenceCreatesCycle(pipelines, editingId, [p.id])).map((p) => p.id);
      return (
        <div className="pipeline-inspector no-scrollbar">
          <div className="pipeline-inspector-title">Sub-pipeline</div>
          <div className="pipeline-inspector-name">{target ? target.name || '(untitled pipeline)' : '⚠ Not set'}</div>
          <button
            type="button"
            className="btn btn-small"
            onClick={(e) =>
              openPicker(
                e.currentTarget,
                pipelines.filter((p) => candidateIds.includes(p.id)).map((p) => ({ id: p.id, label: <>{p.name || '(untitled pipeline)'}</>, filterText: (p.name || '').toLowerCase() })),
                'No other pipelines available (would create a cycle, or none exist yet)',
                (subPipelineId) => updateNode(node.id, { subPipelineId })
              )
            }
          >
            Change target…
          </button>
          {commonFooter}
        </div>
      );
    }

    // 'group' — unlike a sub-pipeline, a Group can never create a reference
    // cycle (it only ever points at snippets), so every saved group is
    // always a valid target — no pipelineReferenceCreatesCycle-style filter
    // needed here.
    const targetGroup = groups.find((g) => g.id === node.groupId);
    return (
      <div className="pipeline-inspector no-scrollbar">
        <div className="pipeline-inspector-title">Group</div>
        <div className="pipeline-inspector-name">{targetGroup ? targetGroup.name || '(untitled group)' : '⚠ Not set'}</div>
        {targetGroup && <div className="pipeline-inspector-meta">{targetGroup.snippetIds.length} snippet(s)</div>}
        <button
          type="button"
          className="btn btn-small"
          onClick={(e) =>
            openPicker(
              e.currentTarget,
              groups.map((g) => ({ id: g.id, label: <>{g.name || '(untitled group)'}</>, filterText: (g.name || '').toLowerCase() })),
              'No groups yet',
              (groupId) => updateNode(node.id, { groupId })
            )
          }
        >
          Change group…
        </button>
        {targetGroup && (
          // The group editor is a `.modal` now (GroupEditorModal.tsx) — it
          // layers above this Pipelines screen without closing it first, so
          // the working-copy graph here is never at risk of being discarded
          // just to edit the group a node points at.
          <button type="button" className="btn btn-small" onClick={() => openGroupEditor(targetGroup)}>
            <Pencil size={12} />
            <span>Edit group…</span>
          </button>
        )}
        <button type="button" className="btn btn-small" onClick={() => duplicateNode(node)}>
          <Copy size={12} />
          <span>Duplicate step</span>
        </button>
        {commonFooter}
      </div>
    );
  }

  const edge = edges.find((e) => e.id === selection.id);
  if (!edge) return null;
  const fromNode = nodes.find((n) => n.id === edge.from);
  const toNode = nodes.find((n) => n.id === edge.to);
  const needsValue = edge.condition === 'exitCode' || edge.condition === 'outputContains';

  function updateEdge(patch: Partial<PipelineEdge>) {
    setEdges(edges.map((e) => (e.id === edge!.id ? { ...e, ...patch } : e)));
  }

  return (
    <div className="pipeline-inspector no-scrollbar">
      <div className="pipeline-inspector-title">Connection</div>
      <div className="pipeline-inspector-meta">
        {fromNode ? pipelineNodeDisplayName(fromNode, snippets, pipelines, groups) : '?'} → {toNode ? pipelineNodeDisplayName(toNode, snippets, pipelines, groups) : '?'}
      </div>
      <label className="field-label">Run the next step when this one…</label>
      <ThemedSelect
        value={edge.condition}
        options={CONDITION_OPTIONS.map(([value, label]) => ({ value, label }))}
        onChange={(condition) => {
          let value = edge.value;
          if (condition === 'exitCode' && typeof value !== 'number') value = 0;
          else if (condition === 'outputContains' && typeof value !== 'string') value = '';
          else if (condition !== 'exitCode' && condition !== 'outputContains') value = null;
          updateEdge({ condition, value });
        }}
      />
      {needsValue && (
        <input
          type={edge.condition === 'exitCode' ? 'number' : 'text'}
          className="field-input"
          placeholder={edge.condition === 'exitCode' ? 'e.g. 2' : 'e.g. ERROR'}
          value={edge.value ?? ''}
          onChange={(e) => updateEdge({ value: edge.condition === 'exitCode' ? Number(e.target.value) || 0 : e.target.value })}
        />
      )}
      <button type="button" className="btn btn-small btn-danger" onClick={() => removeEdge(edge.id)}>
        Delete connection
      </button>
    </div>
  );
}
