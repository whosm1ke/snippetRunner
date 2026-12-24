// PipelineInspector.tsx — the panel beside the canvas: the settings of the
// selected step or connection. With several selected there is nothing here
// that would apply to all of them, so it isn't shown.
import type { ReactNode } from 'react';
import { CopyPlus, Link, Pencil, Trash2 } from 'lucide-react';
import type { Group, JoinMode, Pipeline, PipelineEdge, PipelineNode } from '@shared/types';
import { SHELL_LABELS, newId, pipelineReferenceCreatesCycle, tryCreatePipelineEdge } from '../../../lib/utils';
import { CONDITIONS, NO_NAME, conditionLabel, nodeText } from '../../../lib/pipelineText';
import { showToast } from '../../../lib/toast';
import { openModal } from '../../../store/useEditorStore';
import { openGroupEditor } from '../../../store/useGroupsStore';
import { useSnippetsVersion } from '../../../store/useSnippetsVersion';
import { snippetPickerItems, type PickerItem, type SnippetPickerState } from '../../shared/SnippetPicker';
import { ThemedSelect } from '../../shared/ThemedSelect';
import { state } from '../../../../modules/state';
import { NumberField } from './NumberField';
import type { Selection } from './PipelineCanvas';

const JOIN_MODES: { value: JoinMode; label: string }[] = [
  { value: 'any', label: 'any link is met' },
  { value: 'all', label: 'every link is met' },
];

// The most PipelineSchema (@shared/types) keeps.
const MAX = { retries: 10, delaySeconds: 3600, label: 200, outputText: 500 };

// What a step can run, for the toolbar's "Add" and for "Choose another…" here.
type Choice = Pick<SnippetPickerState, 'items' | 'emptyLabel' | 'searchLabel'>;

const named = (list: (Pipeline | Group)[], noName: string): PickerItem[] => list.map((x) => ({ id: x.id, label: x.name || noName, filterText: x.name.toLowerCase() }));

export function snippetChoice(): Choice {
  return { items: snippetPickerItems(state.snippets), emptyLabel: 'No snippets yet' };
}
export function groupChoice(): Choice {
  return { items: named(state.groups, NO_NAME.group), emptyLabel: 'No groups yet', searchLabel: 'Find a group' };
}
/** Without the ones that would end up inside themselves. */
export function subPipelineChoice(pipelines: Pipeline[], editingId: string | null): Choice {
  const possible = pipelines.filter((p) => p.id !== editingId && !pipelineReferenceCreatesCycle(pipelines, editingId, [p.id]));
  return { items: named(possible, NO_NAME.pipeline), emptyLabel: 'No other pipeline this one could run', searchLabel: 'Find a pipeline' };
}

export type OpenPicker = (anchor: HTMLElement, picker: Omit<SnippetPickerState, 'anchor'>) => void;

interface InspectorProps {
  selection: Selection;
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  pipelines: Pipeline[];
  editingId: string | null;
  setNodes: (nodes: PipelineNode[]) => void;
  setEdges: (edges: PipelineEdge[]) => void;
  setSelection: (selection: Selection) => void;
  openPicker: OpenPicker;
}

function Panel({ title, note, actions, children }: { title: string; note?: string; actions: ReactNode; children: ReactNode }) {
  return (
    <aside className="pipeline-inspector" aria-label="Selected on the canvas">
      <div className="pipeline-inspector-body">
        <h3 className="pipeline-inspector-title cut" data-tip-cut="">{title}</h3>
        {note && <p className="pipeline-inspector-note">{note}</p>}
        {children}
      </div>
      <div className="pipeline-inspector-actions">{actions}</div>
    </aside>
  );
}

function ChangeButton({ onClick }: { onClick: (anchor: HTMLElement) => void }) {
  return <button type="button" className="btn btn-outline" onClick={(e) => onClick(e.currentTarget)}>Choose another…</button>;
}
function EditButton({ what, onClick }: { what: string; onClick: () => void }) {
  return <button type="button" className="btn btn-outline" aria-label={`Edit ${what}`} data-tip={`Edit the ${what} itself`} onClick={onClick}><Pencil /><span>Edit {what}</span></button>;
}

function StepSettings({ node, nodes, edges, pipelines, editingId, setNodes, setEdges, setSelection, openPicker }: InspectorProps & { node: PipelineNode }) {
  const update = (patch: Partial<PipelineNode>) => setNodes(nodes.map((n) => (n.id === node.id ? { ...n, ...patch } : n)));

  function remove() {
    setNodes(nodes.filter((n) => n.id !== node.id));
    setEdges(edges.filter((e) => e.from !== node.id && e.to !== node.id));
    setSelection(null);
  }
  /** Without its connections, and a little aside, so it doesn't lie exactly on the original. */
  function duplicate() {
    const copy: PipelineNode = { ...node, id: newId('node'), x: node.x + 30, y: node.y + 30 };
    setNodes([...nodes, copy]);
    setSelection({ type: 'node', id: copy.id });
  }
  /** The way to connect two steps without dragging, also by keyboard. */
  function connect(anchor: HTMLElement) {
    const targets = nodes.filter((n) => n.id !== node.id).map((n) => ({ id: n.id, label: nodeText(n).title, filterText: nodeText(n).title.toLowerCase() }));
    openPicker(anchor, {
      items: targets,
      emptyLabel: 'No other step yet',
      searchLabel: 'Find a step',
      onPick: (targetId) => {
        const result = tryCreatePipelineEdge(edges, node.id, targetId);
        if (!result.ok) {
          showToast(result.error, 'error');
          return;
        }
        setEdges([...edges, result.edge]);
        setSelection({ type: 'edge', id: result.edge.id });
      },
    });
  }

  function settings(): { title: string; note?: string; fields: ReactNode; canDuplicate?: boolean } {
    switch (node.kind) {
      case 'delay':
        return {
          title: 'Delay',
          fields: (
            <>
              <div>
                <label className="field-label" htmlFor="stepLabel">Caption, optional</label>
                <input id="stepLabel" type="text" className="field-input" maxLength={MAX.label} placeholder={`Wait ${node.delaySeconds} s`} value={node.label} onChange={(e) => update({ label: e.target.value })} />
              </div>
              <NumberField id="stepSeconds" label="Seconds" min={1} max={MAX.delaySeconds} value={node.delaySeconds} onChange={(delaySeconds) => update({ delaySeconds })} />
            </>
          ),
        };
      case 'gate':
        return {
          title: 'Gate',
          fields: (
            <>
              <div>
                <label className="field-label" htmlFor="stepLabel">Question</label>
                <input id="stepLabel" type="text" className="field-input" maxLength={MAX.label} placeholder="Approve deploy?" value={node.label} onChange={(e) => update({ label: e.target.value })} />
              </div>
              <p className="field-hint">The run waits here for your Continue or Abort. A scheduled run can’t ask, so it treats a gate as not approved.</p>
            </>
          ),
        };
      case 'pipeline': {
        const target = pipelines.find((p) => p.id === node.subPipelineId);
        return {
          title: 'Sub-pipeline',
          note: target ? target.name || NO_NAME.pipeline : 'It was deleted. Choose another one.',
          fields: (
            <div className="pipeline-inspector-buttons">
              <ChangeButton onClick={(anchor) => openPicker(anchor, { ...subPipelineChoice(pipelines, editingId), currentId: node.subPipelineId, onPick: (subPipelineId) => update({ subPipelineId }) })} />
            </div>
          ),
        };
      }
      case 'group': {
        const target = state.groups.find((g) => g.id === node.groupId);
        return {
          title: 'Group',
          note: target ? `${target.name || NO_NAME.group}, ${target.snippetIds.length} snippet${target.snippetIds.length === 1 ? '' : 's'}` : 'It was deleted. Choose another one.',
          canDuplicate: true,
          fields: (
            <div className="pipeline-inspector-buttons">
              <ChangeButton onClick={(anchor) => openPicker(anchor, { ...groupChoice(), currentId: node.groupId, onPick: (groupId) => update({ groupId }) })} />
              {target && <EditButton what="group" onClick={() => openGroupEditor(target)} />}
            </div>
          ),
        };
      }
      default: {
        const snippet = state.snippets.find((s) => s.id === node.snippetId);
        return {
          title: nodeText(node).title,
          note: snippet ? `Step · ${SHELL_LABELS[snippet.shell] || snippet.shell} · ${snippet.tag}` : 'Nothing to run. Choose another snippet or delete this step.',
          canDuplicate: true,
          fields: (
            <>
              <div className="pipeline-inspector-buttons">
                <ChangeButton onClick={(anchor) => openPicker(anchor, { ...snippetChoice(), currentId: node.snippetId, onPick: (snippetId) => update({ snippetId }) })} />
                {snippet && <EditButton what="snippet" onClick={() => openModal(snippet)} />}
              </div>
              <div className="pipeline-inspector-pair">
                <NumberField id="stepRetries" label="Retries" hint="Extra attempts if the step fails" min={0} max={MAX.retries} value={node.retries} onChange={(retries) => update({ retries })} />
                {node.retries > 0 && <NumberField id="stepRetryDelay" label="Wait, s" hint="Seconds between the attempts" min={0} value={node.retryDelaySeconds} onChange={(retryDelaySeconds) => update({ retryDelaySeconds })} />}
              </div>
            </>
          ),
        };
      }
    }
  }

  const { title, note, fields, canDuplicate } = settings();
  const outgoing = edges.filter((e) => e.from === node.id);
  return (
    <Panel
      title={title}
      note={note}
      actions={
        <>
          {canDuplicate && <button type="button" className="btn icon-when-narrow" aria-label="Duplicate step" data-tip="Duplicate step" onClick={duplicate}><CopyPlus /><span>Duplicate</span></button>}
          <button type="button" className={canDuplicate ? 'btn btn-danger icon-when-narrow' : 'btn btn-danger'} aria-label="Delete step" data-tip="Delete step (Del)" onClick={remove}><Trash2 /><span>Delete</span></button>
        </>
      }
    >
      {fields}
      {edges.some((e) => e.to === node.id) && (
        <div>
          <label className="field-label" htmlFor="stepJoinMode">Start when</label>
          <ThemedSelect id="stepJoinMode" value={node.joinMode} options={JOIN_MODES} onChange={(joinMode) => update({ joinMode })} />
        </div>
      )}
      <button type="button" className="btn btn-outline pipeline-connect" onClick={(e) => connect(e.currentTarget)}><Link /><span>Connect to…</span></button>
      {outgoing.length > 0 && (
        <div>
          <span className="field-label">Leads to</span>
          {outgoing.map((edge) => {
            const target = nodes.find((n) => n.id === edge.to);
            return (
              <button type="button" key={edge.id} className="pipeline-leads-to" data-tip="Edit this connection" onClick={() => setSelection({ type: 'edge', id: edge.id })}>
                <span className={`condition ${edge.condition}`}>{conditionLabel(edge)}</span>
                <span className="cut">{target ? nodeText(target).title : '?'}</span>
              </button>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

/** What a connection's condition is compared with, when it needs something: kept if it still fits the new condition. */
function valueFor(condition: PipelineEdge['condition'], value: PipelineEdge['value']): PipelineEdge['value'] {
  if (condition === 'exitCode') return typeof value === 'number' ? value : 0;
  if (condition === 'outputContains') return typeof value === 'string' ? value : '';
  return null;
}

function ConnectionSettings({ edge, nodes, edges, setEdges, setSelection }: InspectorProps & { edge: PipelineEdge }) {
  const update = (patch: Partial<PipelineEdge>) => setEdges(edges.map((e) => (e.id === edge.id ? { ...e, ...patch } : e)));
  const titleOf = (id: string) => {
    const node = nodes.find((n) => n.id === id);
    return node ? nodeText(node).title : '?';
  };
  function remove() {
    setEdges(edges.filter((e) => e.id !== edge.id));
    setSelection(null);
  }
  return (
    <Panel
      title="Connection"
      note={`${titleOf(edge.from)} → ${titleOf(edge.to)}`}
      actions={<button type="button" className="btn btn-danger" aria-label="Delete connection" onClick={remove}><Trash2 /><span>Delete</span></button>}
    >
      <div>
        <label className="field-label" htmlFor="edgeCondition">Go on when the step</label>
        <ThemedSelect id="edgeCondition" value={edge.condition} options={CONDITIONS} onChange={(condition) => update({ condition, value: valueFor(condition, edge.value) })} />
      </div>
      {edge.condition === 'exitCode' && <NumberField id="edgeExitCode" label="Exit code" value={Number(edge.value)} onChange={(value) => update({ value })} />}
      {edge.condition === 'outputContains' && (
        <div>
          <label className="field-label" htmlFor="edgeText">Text</label>
          <input id="edgeText" type="text" className="field-input" maxLength={MAX.outputText} placeholder="ERROR" value={edge.value ?? ''} onChange={(e) => update({ value: e.target.value })} />
        </div>
      )}
    </Panel>
  );
}

export function PipelineInspector(props: InspectorProps) {
  useSnippetsVersion(); // the snippet or group a step points at can be edited from here
  const { selection, nodes, edges } = props;
  if (selection?.type === 'node') {
    const node = nodes.find((n) => n.id === selection.id);
    return node ? <StepSettings key={node.id} {...props} node={node} /> : null;
  }
  if (selection?.type === 'edge') {
    const edge = edges.find((e) => e.id === selection.id);
    return edge ? <ConnectionSettings key={edge.id} {...props} edge={edge} /> : null;
  }
  return null;
}
