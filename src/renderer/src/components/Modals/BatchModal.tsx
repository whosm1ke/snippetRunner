// BatchModal.tsx — running several snippets, a group or a pipeline: first the
// dialog that asks in which order and how (not for a pipeline, which says so
// itself), then the results over the whole window (RunResults.tsx).
import { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Play } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { collectPlaceholders, collectPlaceholdersUsedBy, snippetPlaceholders } from '../../lib/utils';
import { closestRow, nextRow } from '../../lib/rowDrag';
import { refreshComputedVariablesFor } from '../../lib/variables';
import { showToast } from '../../lib/toast';
import { persistSnippets } from '../../lib/snippetsStore';
import { BATCH_TITLE, useBatchStore, closeBatchModal, showResultsView, setBatchMode, setBatchStopOnError, setBatchOrder, runBatchList, type BatchMode } from '../../store/useBatchStore';
import { state } from '../../../modules/state';
import { dom } from '../../../modules/dom';
import { refresh } from '../../lib/listView';
import { Dialog } from '../shared/Dialog';
import { RunResults } from './RunResults';
import { ValuesDialog } from './ValuesDialog';

function OrderRow({ snippet, index, drop }: { snippet: Snippet; index: number; drop: 'before' | 'after' | null }) {
  // The whole row moves it, not just the dots: there is nothing else to press in it.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: snippet.id });
  const names = snippetPlaceholders(snippet);
  return (
    <div
      ref={setNodeRef}
      className={['order-row', isDragging && 'dragging', drop && `drop-${drop}`].filter(Boolean).join(' ')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      aria-label={`${index + 1}. ${snippet.name}`}
    >
      <GripVertical />
      <kbd>{index + 1}</kbd>
      <strong className="cut" data-tip-cut="">{snippet.icon ? `${snippet.icon} ` : ''}{snippet.name}</strong>
      <span className="spacer" />
      {names.length > 0 && <span className="field-hint cut order-row-asks" data-tip-cut="">asks for {names.join(', ')}</span>}
    </div>
  );
}

/** As in the list of snippets: the other rows keep still, and a line shows where the dragged one will land. */
const stayInPlace = () => null;

function Order({ order }: { order: Snippet[] }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: nextRow })
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const indexOf = (id: string | null) => order.findIndex((s) => s.id === id);

  function stopDragging() {
    state.dragging = false;
    setActiveId(null);
    setOverId(null);
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestRow}
      onDragStart={(e: DragStartEvent) => {
        state.dragging = true;
        setActiveId(String(e.active.id));
      }}
      onDragOver={(e: DragOverEvent) => setOverId(e.over ? String(e.over.id) : null)}
      onDragCancel={stopDragging}
      onDragEnd={({ active, over }: DragEndEvent) => {
        stopDragging();
        if (over && active.id !== over.id) setBatchOrder(arrayMove(order, indexOf(String(active.id)), indexOf(String(over.id))));
      }}
    >
      <SortableContext items={order.map((s) => s.id)} strategy={stayInPlace}>
        <div>
          {order.map((s, i) => (
            <OrderRow key={s.id} snippet={s} index={i} drop={activeId && s.id === overId && s.id !== activeId ? (indexOf(activeId) < i ? 'after' : 'before') : null} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

const MODES: { mode: BatchMode; label: string }[] = [
  { mode: 'sequential', label: 'In order' },
  { mode: 'parallel', label: 'All at once' },
];

/** Starting what is in the store, after a form for its {{placeholders}} if it has any. `onCancel` is called when that form is closed. */
function useStartBatch(onCancel?: () => void) {
  const { title, order, mode, stopOnError } = useBatchStore();
  /** The {{placeholders}} it is asking values for, while it does. */
  const [asking, setAsking] = useState<string[] | null>(null);

  async function runNow(values?: Record<string, string>) {
    showResultsView();
    const { ran, skipped, notRun } = await runBatchList(order, mode, { stopOnError, values });
    await persistSnippets().catch(() => {}); // only the run counters; already reported, and the batch did run
    state.selectMode = false;
    state.selectedIds.clear();
    dom.selectModeBtn.ariaPressed = 'false';
    document.dispatchEvent(new CustomEvent('batch-selection-changed'));
    refresh();
    showToast(`Batch done: ${[`${ran} ran`, skipped && `${skipped} skipped`, notRun && `${notRun} not run`].filter(Boolean).join(', ')}`);
  }

  async function start() {
    const names = collectPlaceholders(order);
    if (names.length === 0) {
      void runNow();
      return;
    }
    await refreshComputedVariablesFor(names); // so the form starts from live values, not cached ones
    setAsking(names);
  }

  const valuesDialog = asking && (
    <ValuesDialog
      title={title}
      names={asking}
      usedBy={collectPlaceholdersUsedBy(order)}
      onCancel={() => {
        setAsking(null);
        onCancel?.();
      }}
      onRun={(values) => {
        setAsking(null);
        void runNow(values);
      }}
    />
  );
  return { start, valuesDialog };
}

/** A saved group: its order is saved with it, so its Run just runs. */
function StartAtOnce() {
  const { start, valuesDialog } = useStartBatch(closeBatchModal);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  });
  return valuesDialog;
}

function ConfigView() {
  const { title, order, mode, stopOnError } = useBatchStore();
  const { start, valuesDialog } = useStartBatch();
  return (
    <>
      <div className="modal-title-row">
        <h2 id="batchModalTitle">Run {order.length} snippet{order.length === 1 ? '' : 's'}</h2>
        {title !== BATCH_TITLE && <span className="field-hint cut" data-tip-cut="">{title}</span>}
      </div>
      <div className="order-options">
        <div className="segmented" role="group" aria-label="How to run them">
          {MODES.map(({ mode: value, label }) => (
            <button type="button" key={value} className={'segmented-btn' + (mode === value ? ' active' : '')} aria-pressed={mode === value} onClick={() => setBatchMode(value)}>{label}</button>
          ))}
        </div>
        <label className="checkbox-row" data-tip={mode === 'parallel' ? 'Only when they run in order' : undefined}>
          <input type="checkbox" checked={stopOnError} disabled={mode !== 'sequential'} onChange={(e) => setBatchStopOnError(e.target.checked)} />
          <span>Stop if one fails</span>
        </label>
      </div>
      <Order order={order} />
      <div className="modal-actions">
        <button type="button" className="btn" onClick={closeBatchModal}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => void start()}><Play fill="currentColor" stroke="none" /><span>Run</span></button>
      </div>
      {valuesDialog}
    </>
  );
}

export function BatchModal() {
  const { open, view, atOnce } = useBatchStore();
  if (!open) return null;
  if (atOnce && view === 'config') return <StartAtOnce />;
  // The results are a dialog of their own, which takes the focus off the
  // "Run" that opened it — Enter would otherwise press that one again.
  return view === 'results' ? (
    <RunResults />
  ) : (
    <Dialog className="modal modal-list" labelledBy="batchModalTitle" onRequestClose={closeBatchModal}>
      <ConfigView />
    </Dialog>
  );
}
