// Card.tsx — one snippet in the list: a row on the rail with its state,
// name and command. The selected one opens in place to show the whole
// command and its actions; output and the form for {{placeholder}} values
// appear under any row, selected or not.
//
// Nothing in here may hold a run's result or a half-filled form: a search or
// tag filter removes the row, and all of it has to be there when it returns.
// They live in modules/state.ts and lib/paramForms.ts.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { BookMarked, Clock, GripVertical, Layers, NotebookText, Shield, SquareTerminal } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { cardSubtitle, runnableTextOf, snippetPlaceholders } from '../../lib/utils';
import { CardActions, HoverActions } from './CardActions';
import { ParamForm } from './ParamForm';
import { ProcessOutput } from './ProcessOutput';
import { RunOutput } from './RunOutput';
import { StateIcon, type RunState } from '../shared/StateIcon';
import { state } from '../../../modules/state';
import { runWithValues } from '../../lib/cardActions';
import { closeParamForm, paramFormOf } from '../../lib/paramForms';
import { lastRunOf } from '../../lib/lastRuns';
import { STATUS_VIEW, showsProcess } from '../../lib/processEngine';
import { groupsForSnippet } from '../../store/useGroupsStore';
import { useUiStore } from '../../store/useUiStore';

interface CardProps {
  snippet: Snippet;
  index: number;
  selected: boolean;
  /** First and last on its stretch of the rail. */
  first: boolean;
  last: boolean;
  selectMode: boolean;
  /** Its place in the batch being put together, from 1; 0 if it isn't in it. */
  batchPosition: number;
  onSelectForBatch: (id: string, selected: boolean) => void;
  onSelectCard: (index: number) => void;
}

interface DragParts {
  handle?: ReactNode;
  rootRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  className?: string;
}

/** What the icon on the rail and the end of the row say about this snippet's latest run. */
function lastResult(snippet: Snippet, fromProcess: boolean): { state: RunState; short: string; label?: string } {
  const process = state.runningProcesses[snippet.id];
  if (fromProcess && process && process.status !== 'idle') return STATUS_VIEW[process.status];
  const run = state.runs[snippet.id];
  if (run && !fromProcess) return { state: run.status, short: run.short };
  const last = lastRunOf(snippet);
  return last ? { state: last.ok ? 'ok' : 'error', short: last.short, label: last.ok ? 'Last run succeeded' : 'Last run failed' } : { state: 'idle', short: '' };
}

function Badge({ tip, children }: { tip: string; children: ReactNode }) {
  return <span className="card-badge" role="img" aria-label={tip} data-tip={tip}>{children}</span>;
}

function Badges({ snippet }: { snippet: Snippet }) {
  const groups = groupsForSnippet(snippet.id);
  const names = groups.map((g) => g.name || '(untitled group)').join(', ');
  return (
    <>
      {snippet.schedule?.enabled && <Badge tip="Runs on a schedule"><Clock /></Badge>}
      {snippet.elevated && <Badge tip="Runs as administrator"><Shield /></Badge>}
      {snippet.background && <Badge tip={snippet.autoRestart ? 'Background process, restarted if it crashes' : 'Background process'}><SquareTerminal /></Badge>}
      {snippet.externalSource && <Badge tip={`From a subscribed library: ${snippet.externalSource}`}><BookMarked /></Badge>}
      {groups.length > 0 && <Badge tip={groups.length === 1 ? `In group ${names}${groups[0].description ? `: ${groups[0].description}` : ''}` : `In groups: ${names}`}><Layers /></Badge>}
    </>
  );
}

function CardBody({ snippet }: { snippet: Snippet }) {
  const [notesOpen, setNotesOpen] = useState(false);
  return (
    <div className="card-body">
      {snippet.steps?.length ? (
        <ol className="card-command card-steps">
          {snippet.steps.map((step, i) => <li key={i}>{step}</li>)}
        </ol>
      ) : (
        <div className="card-command">{snippet.command}</div>
      )}
      <CardActions snippet={snippet} />
      {snippet.notes && (
        <div className="card-notes">
          <button type="button" className="btn notes-toggle" aria-expanded={notesOpen} onClick={() => setNotesOpen((v) => !v)}><NotebookText /><span>Notes</span></button>
          {notesOpen && <p>{snippet.notes}</p>}
        </div>
      )}
    </div>
  );
}

function CardRow({ snippet, index, selected, first, last, selectMode, batchPosition, onSelectForBatch, onSelectCard, handle, rootRef, style, className }: CardProps & DragParts) {
  const [hovered, setHovered] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const lineRef = useRef<HTMLDivElement>(null);
  // A row that slides under a resting pointer, because the one above it was
  // deleted, gets no pointer event.
  useEffect(() => {
    const under = Boolean(lineRef.current?.closest('.card')?.matches(':hover'));
    if (under !== hovered) setHovered(under);
  });

  const process = state.runningProcesses[snippet.id];
  const run = state.runs[snippet.id];
  // After "Run in the background" was switched off, the stopped process's
  // output stays until the first ordinary run replaces it.
  const fromProcess = showsProcess(snippet) || (!run && Boolean(process?.outputBuffer));
  const result = lastResult(snippet, fromProcess);
  const showProcess = fromProcess && process && !process.outputClosed && (process.status !== 'idle' || Boolean(process.outputBuffer));

  const form = paramFormOf(snippet.id);
  const names = form ? snippetPlaceholders(snippet) : [];

  return (
    <div
      ref={rootRef}
      className={['card rail-row', selected && 'selected', first && 'rail-first', last && 'rail-last', batchPosition > 0 && 'picked', className].filter(Boolean).join(' ')}
      style={style}
      role="listitem"
      aria-current={selected || undefined}
      data-index={index}
      data-snippet-id={snippet.id}
      onClick={() => onSelectCard(index)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div className="rail-node">
        {selectMode ? (
          <input type="checkbox" className="card-select-checkbox" aria-label={`Select ${snippet.name}`} checked={batchPosition > 0} onClick={(e) => e.stopPropagation()} onChange={(e) => onSelectForBatch(snippet.id, e.target.checked)} />
        ) : (
          <StateIcon state={result.state} label={result.label} />
        )}
        {handle}
      </div>
      <div className="rail-main">
        <div className="card-line" ref={lineRef}>
          {snippet.icon && <span className="card-icon" aria-hidden="true">{snippet.icon}</span>}
          <span className="card-title cut" data-tip-cut="">{snippet.name}</span>
          {selected ? <span className="card-meta cut" data-tip-cut="">{cardSubtitle(snippet)}</span> : null}
          <Badges snippet={snippet} />
          {selected ? <span className="spacer" /> : <span className="card-command-inline mono cut">{runnableTextOf(snippet).replace(/\s*\r?\n\s*/g, ' ; ')}</span>}
          <span className={`card-result ${result.state}`}>{result.short}</span>
          {selectMode ? batchPosition > 0 && <kbd aria-label={`Runs number ${batchPosition}`}>{batchPosition}</kbd> : index < 9 && <kbd className="card-quick-num" aria-hidden="true">{index + 1}</kbd>}
          {(hovered || menuOpen) && !selected && !state.dragging && <HoverActions snippet={snippet} onMenu={setMenuOpen} />}
        </div>
        {selected && !selectMode && <CardBody snippet={snippet} />}
        {!selectMode && form && names.length > 0 && (
          <ParamForm
            names={names}
            initialValues={form.values}
            onValuesChange={(values) => { form.values = values; }}
            focusRequested={form.focus}
            onFocused={() => {
              form.focus = false;
              lineRef.current?.parentElement?.querySelector('.param-form')?.scrollIntoView({ block: 'nearest' });
            }}
            onCancel={() => closeParamForm(snippet.id)}
            onRun={(values) => runWithValues(snippet, values)}
          />
        )}
        {!selectMode && (showProcess ? <ProcessOutput snippet={snippet} entry={process} /> : run && !fromProcess && !run.closed && <RunOutput record={run} />)}
      </div>
    </div>
  );
}

/** Which edge of this row, if any, shows where a dragged one will land. */
type DropIndicator = 'before' | 'after' | null;

function SortableCard({ dropIndicator, ...props }: CardProps & { dropIndicator: DropIndicator }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.snippet.id });
  // dnd-kit measures and moves in window pixels, but the row sits inside
  // the scaled .app-shell, where a translate of 100px covers 100px × scale.
  const scale = useUiStore((s) => s.uiScale) / 100;
  return (
    <CardRow
      {...props}
      rootRef={setNodeRef}
      // Translate, not Transform: dnd-kit also stretches a row to the height of the one it is over.
      style={{ transform: CSS.Translate.toString(transform && { ...transform, x: transform.x / scale, y: transform.y / scale }), transition }}
      className={[isDragging && 'dragging', dropIndicator && `drop-${dropIndicator}`].filter(Boolean).join(' ')}
      handle={
        // In the Tab order for the selected row only: otherwise leaving the list with the keyboard takes one Tab per snippet.
        <span className="drag-handle" {...attributes} {...listeners} tabIndex={props.selected ? 0 : -1} aria-label={`Move ${props.snippet.name}`} data-tip="Drag to reorder">
          <GripVertical />
        </span>
      }
    />
  );
}

export function Card({ reorderable, dropIndicator, ...props }: CardProps & { reorderable: boolean; dropIndicator: DropIndicator }) {
  return reorderable ? <SortableCard {...props} dropIndicator={dropIndicator} /> : <CardRow {...props} />;
}
