// PipelineEditor.tsx — builds one pipeline: its name, the canvas with its
// steps, the inspector beside it, and the schedule.
//
// It owns `nodes`/`edges` in this app's own saved shape as a working copy,
// written back only by Save, and hands them to PipelineCanvas as plain,
// controlled data; only PipelineCanvas.tsx and lib/pipelineFlow.ts know that
// React Flow has a shape of its own.
import { useEffect, useState } from 'react';
import { ArrowLeft, Wand2, Clock, ShieldQuestion, Waypoints, PlusCircle, SlidersHorizontal, Layers } from 'lucide-react';
import { InfoHint } from '../../shared/InfoHint';
import type { Pipeline, PipelineNode, PipelineEdge, NodeKind, ScheduleType, Snippet, Group } from '@shared/types';
import { VALID_SCHEDULE_TYPES } from '@shared/types';
import { newId, pipelineReferenceCreatesCycle } from '../../../lib/utils';
import { showToast } from '../../../lib/toast';
import { SnippetPickerMenu, snippetPickerItems, type PickerItem, type SnippetPickerState } from '../../shared/SnippetPicker';
import { PipelineCanvas, type Selection } from './PipelineCanvas';
import { PipelineInspector } from './PipelineInspector';
import { useValuesForRun } from './useValuesForRun';
import { freeNodePosition, layoutPipelineNodes } from '../../../lib/pipelineLayout';
import { usePipelinesStore, backFromPipelineEditor, savePipelinesList } from '../../../store/usePipelinesStore';
import { state } from '../../../../modules/state';

function blankNode(kind: NodeKind, x: number, y: number): PipelineNode {
  return {
    id: newId('node'), kind, snippetId: '', subPipelineId: '', groupId: '', delaySeconds: 5, label: '',
    retries: 0, retryDelaySeconds: 5, joinMode: 'any', x, y,
  };
}

export function PipelineEditor({ editingId }: { editingId: string | null }) {
  const { pipelines } = usePipelinesStore();
  const editingPipeline = editingId ? pipelines.find((p) => p.id === editingId) : null;
  const { runWithGate, gateModal } = useValuesForRun();

  const [name, setName] = useState(editingPipeline?.name || '');
  const [description, setDescription] = useState(editingPipeline?.description || '');
  // The working copy — only written back to the saved list on Save; Cancel
  // (or just navigating away) discards it. Deep-copied from the saved
  // pipeline so mutating it here never touches the saved one. Handed to
  // PipelineCanvas as plain, controlled data — see this file's header
  // comment on why the React Flow shape itself never leaks up to here.
  const [nodes, setNodes] = useState<PipelineNode[]>(() => (editingPipeline ? editingPipeline.nodes.map((n) => ({ ...n })) : []));
  const [edges, setEdges] = useState<PipelineEdge[]>(() => (editingPipeline ? editingPipeline.edges.map((e) => ({ ...e })) : []));
  const [selection, setSelection] = useState<Selection>(null);
  const [picker, setPicker] = useState<SnippetPickerState | null>(null);
  const [fitViewSignal, setFitViewSignal] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scheduleEnabled, setScheduleEnabled] = useState(Boolean(editingPipeline?.schedule?.enabled));
  const [scheduleType, setScheduleType] = useState<ScheduleType>(editingPipeline?.schedule?.type || 'interval');
  const [intervalMinutes, setIntervalMinutes] = useState(String(editingPipeline?.schedule?.intervalMinutes || 60));
  const [dailyTime, setDailyTime] = useState(editingPipeline?.schedule?.dailyTime || '09:00');
  const [cronExpr, setCronExpr] = useState(editingPipeline?.schedule?.cronExpr || '*/15 * * * *');
  const [maxConcurrency, setMaxConcurrency] = useState(String(editingPipeline?.maxConcurrency || 0));

  useEffect(() => {
    const t = setTimeout(() => document.getElementById('pipelineNameInput')?.focus(), 0);
    return () => clearTimeout(t);
  }, []);

  function placeAndSelect(node: PipelineNode) {
    setNodes([...nodes, node]);
    setSelection({ type: 'node', id: node.id });
    // <ReactFlow fitView> only ever fires once, on this component's first
    // mount — which for a brand-new pipeline happens against zero nodes (a
    // no-op). Without re-fitting here too, a step (and its connection
    // handles) can land outside the visible, clipped canvas area and never
    // come back into view on their own.
    setFitViewSignal((v) => v + 1);
  }

  function addSnippetStep(snippetId: string) {
    const pos = freeNodePosition(nodes);
    placeAndSelect({ ...blankNode('step', pos.x, pos.y), snippetId });
  }
  function addDelay() {
    const pos = freeNodePosition(nodes);
    placeAndSelect(blankNode('delay', pos.x, pos.y));
  }
  function addGate() {
    const pos = freeNodePosition(nodes);
    placeAndSelect(blankNode('gate', pos.x, pos.y));
  }
  function addSubPipeline(subPipelineId: string) {
    const pos = freeNodePosition(nodes);
    placeAndSelect({ ...blankNode('pipeline', pos.x, pos.y), subPipelineId });
  }
  function addGroupNode(groupId: string) {
    const pos = freeNodePosition(nodes);
    placeAndSelect({ ...blankNode('group', pos.x, pos.y), groupId });
  }

  /** Lays every node out left-to-right via `dagre` (pipelineLayout.ts) — a one-click fix for a graph that's turned into a tangle after a lot of free-form dragging — then fits the viewport to the result. */
  function autoArrange() {
    if (nodes.length === 0) return;
    setNodes(layoutPipelineNodes(nodes, edges));
    setFitViewSignal((v) => v + 1);
  }

  async function save() {
    const finalName = name.trim() || 'Untitled pipeline';
    const finalDescription = description.trim();
    if (nodes.length === 0) {
      showToast('Add at least one step before saving', 'error');
      return;
    }
    const id = editingId || newId('pipe');
    const subPipelineIds = nodes.filter((n) => n.kind === 'pipeline' && n.subPipelineId).map((n) => n.subPipelineId);
    if (pipelineReferenceCreatesCycle(pipelines, id, subPipelineIds)) {
      showToast("Can't save — one of these sub-pipelines eventually points back to this one", 'error');
      return;
    }
    const existingSchedule = editingPipeline?.schedule;
    const schedule = scheduleEnabled
      ? {
          enabled: true,
          type: scheduleType,
          intervalMinutes: Number(intervalMinutes) || 60,
          dailyTime: dailyTime || '09:00',
          cronExpr: cronExpr.trim() || '*/15 * * * *',
          lastRunAt: existingSchedule ? existingSchedule.lastRunAt : null,
          paramValues: existingSchedule ? existingSchedule.paramValues : null,
        }
      : null;
    const pipeline: Pipeline = { id, name: finalName, description: finalDescription, nodes, edges, schedule, maxConcurrency: Math.max(0, Number(maxConcurrency) || 0) };
    const idx = pipelines.findIndex((p) => p.id === id);
    const nextList = idx >= 0 ? pipelines.map((p, i) => (i === idx ? pipeline : p)) : [...pipelines, pipeline];
    await savePipelinesList(nextList);
    showToast(`Saved pipeline "${finalName}"`);
    backFromPipelineEditor();
  }

  async function remove() {
    const idx = pipelines.findIndex((p) => p.id === editingId);
    if (idx < 0) return;
    const removed = pipelines[idx];
    await savePipelinesList(pipelines.filter((_, i) => i !== idx));
    showToast(`Deleted pipeline "${removed.name || '(untitled pipeline)'}"`);
    backFromPipelineEditor();
  }

  async function runFromEditor() {
    // false: keep the canvas mounted so the run actually paints onto it —
    // see useValuesForRun()'s header comment.
    await runWithGate({ nodes, edges, maxConcurrency: Math.max(0, Number(maxConcurrency) || 0) }, false);
  }

  return (
    <>
      <div className="screen-header">
        <button type="button" className="icon-btn" title="Back to pipelines" onClick={backFromPipelineEditor}>
          <ArrowLeft size={16} />
        </button>
        <div className="screen-header-title">
          <input type="text" id="pipelineNameInput" className="field-input" placeholder="Pipeline name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <input type="text" className="field-input pipeline-description-input" placeholder="Description (optional)" autoComplete="off" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="pipeline-toolbar">
        <div className="pipeline-toolbar-group" title="Add to this pipeline">
          <button type="button" className="btn btn-small" onClick={(e) => setPicker({ anchor: e.currentTarget.getBoundingClientRect(), items: snippetPickerItems(state.snippets as Snippet[]), emptyLabel: 'No snippets yet', onPick: addSnippetStep })}>
            <PlusCircle size={12} />
            <span>Snippet</span>
          </button>
          <button type="button" className="btn btn-small" title="Add a pure wait — no snippet involved" onClick={addDelay}>
            <Clock size={12} />
            <span>Delay</span>
          </button>
          <button type="button" className="btn btn-small" title="Pause an interactive run for manual approval" onClick={addGate}>
            <ShieldQuestion size={12} />
            <span>Gate</span>
          </button>
          <button
            type="button"
            className="btn btn-small"
            title="Run another saved pipeline inline"
            onClick={(e) => {
              const items: PickerItem[] = pipelines
                .filter((p) => p.id !== editingId && !pipelineReferenceCreatesCycle(pipelines, editingId, [p.id]))
                .map((p) => ({ id: p.id, label: <>{p.name || '(untitled pipeline)'}</>, filterText: (p.name || '').toLowerCase() }));
              setPicker({ anchor: e.currentTarget.getBoundingClientRect(), items, emptyLabel: 'No other pipelines available yet', onPick: addSubPipeline });
            }}
          >
            <Waypoints size={12} />
            <span>Sub-pipeline</span>
          </button>
          <button
            type="button"
            className="btn btn-small"
            title="Run every snippet in a saved Group inline"
            onClick={(e) => {
              const items: PickerItem[] = (state.groups as Group[]).map((g) => ({ id: g.id, label: <>{g.name || '(untitled group)'}</>, filterText: (g.name || '').toLowerCase() }));
              setPicker({ anchor: e.currentTarget.getBoundingClientRect(), items, emptyLabel: 'No groups yet', onPick: addGroupNode });
            }}
          >
            <Layers size={12} />
            <span>Group</span>
          </button>
        </div>
        <span className="pipeline-toolbar-divider" />
        <div className="pipeline-toolbar-group" title="Layout & configuration">
          <button type="button" className="btn btn-small" title="Lay every step out automatically" onClick={autoArrange}>
            <Wand2 size={12} />
            <span>Auto-arrange</span>
          </button>
          <button type="button" className={'btn btn-small' + (scheduleEnabled ? ' active' : '')} title="Schedule & concurrency" onClick={() => setSettingsOpen((v) => !v)}>
            <SlidersHorizontal size={12} />
            <span>Settings</span>
          </button>
        </div>
        <span className="hint-spacer" />
        <InfoHint text="Drag a step to move it · drag its right dot onto another to connect · click a step or connection to edit it · Delete removes what's selected" />
      </div>
      {settingsOpen && (
        <div className="schedule-settings-panel">
          <label className="checkbox-row" htmlFor="pipelineScheduleToggle">
            <input type="checkbox" id="pipelineScheduleToggle" checked={scheduleEnabled} onChange={(e) => setScheduleEnabled(e.target.checked)} />
            <span>Run this whole pipeline on a schedule</span>
          </label>
          {scheduleEnabled && (
            <div>
              <div className="segmented">
                {(['interval', 'daily', 'cron'] as ScheduleType[]).filter((t) => (VALID_SCHEDULE_TYPES as readonly string[]).includes(t)).map((t) => (
                  <button type="button" key={t} className={'segmented-btn' + (scheduleType === t ? ' active' : '')} onClick={() => setScheduleType(t)}>
                    {t === 'interval' ? 'Every N minutes' : t === 'daily' ? 'Daily at' : 'Cron'}
                  </button>
                ))}
              </div>
              {scheduleType === 'interval' && (
                <div className="schedule-field-row">
                  <input type="number" className="field-input" min={1} value={intervalMinutes} onChange={(e) => setIntervalMinutes(e.target.value)} />
                  <span className="field-hint">minutes</span>
                </div>
              )}
              {scheduleType === 'daily' && (
                <div className="schedule-field-row">
                  <input type="time" className="field-input" value={dailyTime} onChange={(e) => setDailyTime(e.target.value)} />
                </div>
              )}
              {scheduleType === 'cron' && (
                <div className="schedule-field-row">
                  <input type="text" className="field-input" placeholder="*/15 * * * *" value={cronExpr} onChange={(e) => setCronExpr(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <label className="field-label">Max steps running at once</label>
          <div className="schedule-field-row">
            <input type="number" className="field-input" min={0} value={maxConcurrency} onChange={(e) => setMaxConcurrency(e.target.value)} />
            <span className="field-hint">0 = unlimited</span>
          </div>
        </div>
      )}
      <div className="pipeline-editor-body">
        <div className={'pipeline-canvas-wrap' + (nodes.length === 0 ? ' pipeline-canvas-empty-hint' : '')}>
          <PipelineCanvas
            nodes={nodes}
            edges={edges}
            selection={selection}
            onNodesChange={setNodes}
            onEdgesChange={setEdges}
            onSelectionChange={setSelection}
            fitViewSignal={fitViewSignal}
          />
        </div>
        <PipelineInspector
          selection={selection}
          nodes={nodes}
          edges={edges}
          pipelines={pipelines}
          editingId={editingId}
          setNodes={setNodes}
          setEdges={setEdges}
          setSelection={setSelection}
          openPicker={(anchor, items, emptyLabel, onPick) => setPicker({ anchor: anchor.getBoundingClientRect(), items, emptyLabel, onPick })}
        />
      </div>
      <div className="screen-footer screen-footer-left">
        {editingPipeline ? (
          <button type="button" className="btn btn-ghost btn-danger" onClick={remove}>
            Delete pipeline
          </button>
        ) : (
          <span />
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={runFromEditor}>
            Run
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save pipeline
          </button>
        </div>
      </div>
      {picker && <SnippetPickerMenu picker={picker} onClose={() => setPicker(null)} />}
      {gateModal}
    </>
  );
}
