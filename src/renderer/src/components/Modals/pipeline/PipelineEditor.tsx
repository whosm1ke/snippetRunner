// PipelineEditor.tsx — builds one pipeline: its name, the canvas with its
// steps, the inspector beside it, and the schedule.
//
// It owns `nodes` and `edges` in this app's own saved shape as a working
// copy, written back only by Save, and hands them to PipelineCanvas as
// plain, controlled data.
import { useEffect, useState } from 'react';
import { ArrowLeft, Clock, ListTree, Play, Trash2 } from 'lucide-react';
import type { NodeKind, Pipeline, PipelineEdge, PipelineNode } from '@shared/types';
import { newId, pipelineReferenceCreatesCycle } from '../../../lib/utils';
import { NO_NAME, unsavedPipelineText } from '../../../lib/pipelineText';
import { clearRunState } from '../../../lib/pipelineRunState';
import { showToast } from '../../../lib/toast';
import { freeNodePosition, layoutPipelineNodes } from '../../../lib/pipelineLayout';
import { usePipelinesStore, backFromPipelineEditor, backFromPipelineEditorNow, discardPipelineChanges, keepEditingPipeline, pipelineGuard, savePipelinesList, savedPipelines } from '../../../store/usePipelinesStore';
import { DiscardChangesDialog } from '../../shared/ConfirmDialog';
import { FieldError } from '../../shared/FieldError';
import { IconButton } from '../../shared/IconButton';
import { InfoHint } from '../../shared/InfoHint';
import { SnippetPickerMenu, type SnippetPickerState } from '../../shared/SnippetPicker';
import { buildSchedule, scheduleFieldsFrom, scheduleProblem, type ScheduleFields } from '../../shared/scheduleForm';
import { useSaveOnce } from '../../shared/useSaveOnce';
import { ScheduleRow } from '../ScheduleRow';
import { CanvasMenu } from './CanvasMenu';
import { NumberField } from './NumberField';
import { PipelineCanvas, type Selection } from './PipelineCanvas';
import { PipelineInspector, groupChoice, snippetChoice, subPipelineChoice, type OpenPicker } from './PipelineInspector';
import { KIND_ICON } from './PipelineNode';
import { useValuesForRun } from './useValuesForRun';

// PipelineSchema (@shared/types) cuts anything beyond these silently.
const LIMITS = { name: 100, description: 500, steps: 50 };

const HOW_TO = 'Drag a step to move it. Drag the dot on its right onto another step to connect them. Click a step or a connection to edit it. Shift and drag selects several. Delete removes what is selected; a right click opens a menu.';

function AddButton({ kind, name, hint, onClick }: { kind: NodeKind; name: string; hint: string; onClick: (anchor: HTMLElement) => void }) {
  const Icon = KIND_ICON[kind];
  return (
    <button type="button" className="btn icon-when-narrow" aria-label={`Add ${name}`} data-tip={`${name}: ${hint}`} onClick={(e) => onClick(e.currentTarget)}>
      <Icon />
      <span>{name}</span>
    </button>
  );
}

function newNode(kind: NodeKind, nodes: PipelineNode[], edges: PipelineEdge[], selectedId: string | null, target: Partial<PipelineNode>): PipelineNode {
  const after = nodes.find((n) => n.id === selectedId) ?? nodes.at(-1);
  const connected = after !== undefined && edges.some((e) => e.from === after.id || e.to === after.id);
  return {
    id: newId('node'), kind, snippetId: '', subPipelineId: '', groupId: '', delaySeconds: 5, label: '',
    retries: 0, retryDelaySeconds: 5, joinMode: 'any', ...freeNodePosition(nodes, after, nodes.length > 1 && !connected), ...target,
  };
}

export function PipelineEditor({ editingId }: { editingId: string | null }) {
  const { pipelines, confirmDiscard } = usePipelinesStore();
  const { runPipeline, valuesDialog } = useValuesForRun();
  const saveOnce = useSaveOnce();
  const [saved] = useState(() => pipelines.find((p) => p.id === editingId));

  const [name, setName] = useState(saved?.name ?? '');
  const [description, setDescription] = useState(saved?.description ?? '');
  const [nodes, setNodes] = useState<PipelineNode[]>(saved?.nodes ?? []);
  const [edges, setEdges] = useState<PipelineEdge[]>(saved?.edges ?? []);
  const [schedule, setSchedule] = useState<ScheduleFields>(() => scheduleFieldsFrom(saved?.schedule));
  const [maxConcurrency, setMaxConcurrency] = useState(saved?.maxConcurrency ?? 0);

  const work = JSON.stringify({ name, description, nodes, edges, schedule, maxConcurrency });
  const [workAtStart] = useState(work);
  useEffect(() => pipelineGuard.watch(() => work !== workAtStart), [work, workAtStart]);

  const [selection, setSelection] = useState<Selection>(null);
  const [picker, setPicker] = useState<SnippetPickerState | null>(null);
  const [fitViewSignal, setFitViewSignal] = useState(0);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  useEffect(() => {
    clearRunState(); // what the canvas shows is about runs started from here
    const nav = document.getElementById('navBar')!;
    nav.inert = true; // it is under the editor now: Tab must not get to it
    const t = setTimeout(() => document.getElementById('pipelineNameInput')?.focus(), 0);
    return () => {
      nav.inert = false;
      clearTimeout(t);
    };
  }, []);

  /** A second click on the same button closes the menu again. */
  const openPicker: OpenPicker = (anchor, choice) => setPicker((now) => (now ? null : { anchor: anchor.getBoundingClientRect(), ...choice }));

  function add(kind: NodeKind, target: Partial<PipelineNode> = {}) {
    if (nodes.length >= LIMITS.steps) {
      showToast(`A pipeline can have ${LIMITS.steps} steps at most`, 'error');
      return;
    }
    const node = newNode(kind, nodes, edges, selection?.type === 'node' ? selection.id : null, target);
    setNodes([...nodes, node]);
    setSelection({ type: 'node', id: node.id });
    setFitViewSignal((v) => v + 1); // the new step may lie outside what is in view
  }

  function arrange() {
    setNodes(layoutPipelineNodes(nodes, edges));
    setFitViewSignal((v) => v + 1);
  }

  async function save() {
    if (nodes.length === 0) {
      showToast('Add at least one step before saving', 'error');
      return;
    }
    const problem = schedule.scheduleEnabled ? scheduleProblem(schedule) : null;
    setScheduleError(problem?.message ?? null);
    if (problem) {
      setScheduleOpen(true);
      setTimeout(() => document.getElementById('pipelineSchedule')?.focus(), 0); // once it is drawn
      return;
    }
    // The list as it is now: a scheduled run updates it meanwhile.
    const latest = savedPipelines();
    const id = editingId ?? newId('pipe');
    if (pipelineReferenceCreatesCycle(latest, id, nodes.filter((n) => n.kind === 'pipeline' && n.subPipelineId).map((n) => n.subPipelineId))) {
      showToast('Not saved: one of its sub-pipelines leads back to this pipeline', 'error');
      return;
    }
    const existing = latest.find((p) => p.id === id);
    const pipeline: Pipeline = {
      id,
      name: name.trim() || 'Untitled pipeline',
      description: description.trim(),
      nodes,
      edges,
      schedule: buildSchedule(schedule, existing?.schedule ?? null, existing?.schedule?.paramValues ?? null),
      maxConcurrency,
    };
    await savePipelinesList(existing ? latest.map((p) => (p.id === id ? pipeline : p)) : [...latest, pipeline]);
    showToast(`Saved pipeline “${pipeline.name}”`);
    backFromPipelineEditorNow();
  }

  async function remove() {
    const latest = savedPipelines();
    const removed = latest.find((p) => p.id === editingId);
    if (!removed) return;
    await savePipelinesList(latest.filter((p) => p !== removed));
    showToast(`Deleted pipeline “${removed.name || NO_NAME.pipeline}”`);
    backFromPipelineEditorNow();
  }

  const canvas = (
    <div className="pipeline-canvas">
      <PipelineCanvas nodes={nodes} edges={edges} selection={selection} onNodesChange={setNodes} onEdgesChange={setEdges} onSelectionChange={setSelection} fitViewSignal={fitViewSignal} />
      {nodes.length === 0 && (
        <div className="pipeline-canvas-empty">
          <strong>No steps yet</strong>
          <p>Add a snippet above, then another one, and drag from the dot on the right of the first to the second.</p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="screen-header pipeline-header">
        <IconButton label="Back" onClick={backFromPipelineEditor}><ArrowLeft /></IconButton>
        <h2 className="visually-hidden">{saved ? 'Edit pipeline' : 'New pipeline'}</h2>
        <input type="text" id="pipelineNameInput" className="field-input" placeholder="Pipeline name" aria-label="Pipeline name" autoComplete="off" maxLength={LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
        <input type="text" className="field-input" placeholder="Description, optional" aria-label="Description, optional" autoComplete="off" maxLength={LIMITS.description} value={description} onChange={(e) => setDescription(e.target.value)} />
        <button type="button" className="btn btn-outline" onClick={() => void runPipeline({ name: name.trim(), nodes, edges, maxConcurrency })}><Play fill="currentColor" stroke="none" /><span>Run</span></button>
        <button type="button" className="btn btn-primary" onClick={() => saveOnce(save)}>Save</button>
      </div>

      <div className="pipeline-toolbar">
        <span className="field-hint">Add</span>
        <AddButton kind="step" name="Snippet" hint="runs one of your snippets" onClick={(anchor) => openPicker(anchor, { ...snippetChoice(), onPick: (snippetId) => add('step', { snippetId }) })} />
        <AddButton kind="delay" name="Delay" hint="waits, without running anything" onClick={() => add('delay')} />
        <AddButton kind="gate" name="Gate" hint="stops and asks you before going on" onClick={() => add('gate')} />
        <AddButton kind="pipeline" name="Sub-pipeline" hint="runs another saved pipeline as one step" onClick={(anchor) => openPicker(anchor, { ...subPipelineChoice(pipelines, editingId), onPick: (subPipelineId) => add('pipeline', { subPipelineId }) })} />
        <AddButton kind="group" name="Group" hint="runs every snippet of a saved group as one step" onClick={(anchor) => openPicker(anchor, { ...groupChoice(), onPick: (groupId) => add('group', { groupId }) })} />
        <span className="spacer" />
        <InfoHint text={HOW_TO} />
        <button type="button" className="btn icon-when-narrow" aria-label="Arrange" data-tip="Lay all steps out from left to right" onClick={arrange}><ListTree /><span>Arrange</span></button>
        <button type="button" className="btn" aria-expanded={scheduleOpen} data-tip="Run it on a schedule, or limit how many steps run at once" onClick={() => setScheduleOpen((v) => !v)}><Clock /><span>{schedule.scheduleEnabled ? 'Schedule on' : 'Schedule'}</span></button>
        {saved && <IconButton label="Delete pipeline" className="icon-btn-danger" onClick={() => saveOnce(remove)}><Trash2 /></IconButton>}
      </div>

      {scheduleOpen && (
        <div className="pipeline-schedule">
          <ScheduleRow fieldId="pipelineSchedule" fields={schedule} onChange={(patch) => { setSchedule((s) => ({ ...s, ...patch })); setScheduleError(null); }} invalid={scheduleError !== null} />
          <span className="spacer" />
          <NumberField id="pipelineConcurrency" label="Steps at once" hint="0 means no limit" min={0} value={maxConcurrency} onChange={setMaxConcurrency} />
          <FieldError id="pipelineSchedule" message={scheduleError} />
        </div>
      )}

      <div className="pipeline-editor-body">
        <CanvasMenu nodes={nodes} edges={edges} setNodes={setNodes} setEdges={setEdges} setSelection={setSelection}>{canvas}</CanvasMenu>
        <PipelineInspector selection={selection} nodes={nodes} edges={edges} pipelines={pipelines} editingId={editingId} setNodes={setNodes} setEdges={setEdges} setSelection={setSelection} openPicker={openPicker} />
      </div>
      {picker && <SnippetPickerMenu picker={picker} onClose={() => setPicker(null)} />}
      {valuesDialog}
      {confirmDiscard && <DiscardChangesDialog text={unsavedPipelineText({ isNew: !saved, name, nodes, edges })} onDiscard={discardPipelineChanges} onKeep={keepEditingPipeline} />}
    </>
  );
}
