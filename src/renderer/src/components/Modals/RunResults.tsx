// RunResults.tsx — a batch, group or pipeline while it runs and after: one
// row per snippet or step on the rail, over the whole window. It is the only
// place to follow the run and to answer an approval gate, and nothing opens
// it again, so it can't be closed before the run is over (Escape neither:
// lib/surfaces.ts).
import { useEffect, useRef } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { formatDuration } from '@shared/duration';
import { NOT_NEEDED } from '../../lib/pipelineText';
import { useBatchStore, closeBatchModal, resolveGate, toggleRowBody, type BatchRow, type RowStatus } from '../../store/useBatchStore';
import { Dialog } from '../shared/Dialog';
import { IconButton } from '../shared/IconButton';
import { StateIcon, type RunState } from '../shared/StateIcon';

const STATE: Record<RowStatus, RunState> = { pending: 'idle', running: 'running', ok: 'ok', error: 'error', skipped: 'skipped', 'not-run': 'skipped', gate: 'waiting', aborted: 'error' };

/** The question of an approval gate. The question takes the focus, not its first button: an Enter meant for the form before must not answer it. */
function Gate({ row }: { row: BatchRow }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!document.activeElement?.closest('.run-gate')) ref.current?.focus();
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  function answer(approved: boolean) {
    ref.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true }); // the buttons are about to go
    resolveGate(row.id, approved);
  }
  return (
    <div className="run-gate" ref={ref} tabIndex={-1} role="group" aria-label={`${row.name}. ${row.text}`}>
      <p>{row.text}</p>
      <button type="button" className="btn btn-primary" onClick={() => answer(true)}><Check /><span>Continue</span></button>
      <button type="button" className="btn btn-outline" onClick={() => answer(false)}><X /><span>Abort</span></button>
    </div>
  );
}

function Row({ row, first, last }: { row: BatchRow; first: boolean; last: boolean }) {
  const parts = useBatchStore().rows.filter((r) => r.parentId === row.id);
  const waiting = row.status === 'gate';
  const hasBody = !waiting && Boolean(row.text || row.output);
  const line = (
    <>
      {row.icon && <span className="card-icon" aria-hidden="true">{row.icon}</span>}
      <strong className="entry-name cut" data-tip-cut="">{row.name}</strong>
      <span className="spacer" />
      <span className={`entry-meta cut ${row.status}`} data-tip-cut="">{row.note}</span>
      {hasBody && (row.bodyVisible ? <ChevronUp /> : <ChevronDown />)}
    </>
  );
  return (
    <div className={['rail-row run-row', row.status, waiting && 'selected', first && 'rail-first', last && 'rail-last'].filter(Boolean).join(' ')}>
      <span className="rail-node"><StateIcon state={STATE[row.status]} /></span>
      <div className="rail-main">
        {hasBody ? <button type="button" className="entry-line" aria-expanded={row.bodyVisible} onClick={() => toggleRowBody(row.id)}>{line}</button> : <div className="entry-line">{line}</div>}
        {waiting && <Gate row={row} />}
        {hasBody && row.bodyVisible && (
          <div className="run-body">
            {row.output && <div className="card-output-body" tabIndex={0} role="region" aria-label={`Output of ${row.name}`}>{row.output}</div>}
            {row.text && <p>{row.text}</p>}
          </div>
        )}
        {parts.length > 0 && <Rows rows={parts} />}
      </div>
    </div>
  );
}

function Rows({ rows }: { rows: BatchRow[] }) {
  return (
    <div className="run-rows">
      {rows.map((r, i) => <Row key={r.id} row={r} first={i === 0} last={i === rows.length - 1} />)}
    </div>
  );
}

function summary(rows: BatchRow[], running: boolean): { text: string; failed: boolean } {
  const count = (...statuses: RowStatus[]) => rows.filter((r) => statuses.includes(r.status)).length;
  const failed = count('error');
  if (running) return { text: `${rows.length - count('pending', 'running', 'gate')} of ${rows.length} done`, failed: false };
  if (failed > 0) return { text: `${failed} of ${rows.length} failed`, failed: true };
  const aborted = rows.find((r) => r.status === 'aborted');
  if (aborted) return { text: `Aborted at “${aborted.name}”`, failed: false };
  const done = count('ok');
  if (done === rows.length) return { text: 'All done', failed: false };
  const notNeeded = rows.filter((r) => r.status === 'not-run' && r.note === NOT_NEEDED).length;
  const parts = [`${done} ran`, notNeeded && `${notNeeded} not needed`, count('not-run') > notNeeded && `${count('not-run') - notNeeded} not run`, count('skipped') && `${count('skipped')} skipped`];
  return { text: parts.filter(Boolean).join(', '), failed: false };
}

export function RunResults() {
  const { title, detail, rows, running, startedAt, finishedAt } = useBatchStore();
  const steps = rows.filter((r) => r.parentId === null);
  const waiting = rows.some((r) => r.status === 'gate');
  const { text, failed } = summary(steps, running);
  return (
    <Dialog className="sheet" labelledBy="runResultsTitle" onRequestClose={() => {}}>
      <div className="screen-header">
        {running ? <span className="run-state"><StateIcon state={waiting ? 'waiting' : 'running'} /></span> : <IconButton label="Back" onClick={closeBatchModal}><ArrowLeft /></IconButton>}
        <div className="screen-header-title">
          <h2 id="runResultsTitle"><span className="cut" data-tip-cut="">{title}</span></h2>
          <span className={waiting ? 'field-hint run-waiting' : 'field-hint'} role="status">{waiting ? 'Waiting for you' : running ? detail : `Finished in ${formatDuration(finishedAt - startedAt)}`}</span>
        </div>
      </div>
      <div className="screen-body run-results"><Rows rows={steps} /></div>
      <div className="screen-footer">
        <span className={failed ? 'run-summary failed' : 'run-summary'} role="status">{text}</span>
        <span className="spacer" />
        {running ? <span className="field-hint">You can close this when the run is over</span> : <button type="button" className="btn btn-primary" onClick={closeBatchModal}>Close</button>}
      </div>
    </Dialog>
  );
}
