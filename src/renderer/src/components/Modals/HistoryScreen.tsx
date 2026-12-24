// HistoryScreen.tsx — every run of the last while, newest first: what it
// printed, and a way to run it again. A clicked Windows notification opens
// this over whatever is on screen, a half-made pipeline included, so unlike
// the other screens it doesn't replace the one below but lies on top of it
// (lib/surfaces.ts closes it first).
import { Fragment, useEffect, useRef, useState, type RefObject } from 'react';
import { Copy, Check, History, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { HistoryEntry } from '@shared/types';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { EmptyState } from '../shared/EmptyState';
import { FieldError } from '../shared/FieldError';
import { IconButton } from '../shared/IconButton';
import { StateIcon } from '../shared/StateIcon';
import { trimOutput } from '../../lib/utils';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { useSnippetsVersion } from '../../store/useSnippetsVersion';
import { useHistoryStore, clearHistory, closeHistory, loadHistory, rerunFromHistory, setHistoryQuery } from '../../store/useHistoryStore';
import { state } from '../../../modules/state';
import { CantRead } from './CantRead';
import { Screen } from './Screen';
import { historyRows, type HistoryRow } from './historyRows';

/** While this is open the screen under it is out of reach of the keyboard, and gets the focus back afterwards. */
function useOnTop(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    const covered = Array.from(document.querySelectorAll<HTMLElement>('.screen')).filter((el) => el !== ref.current);
    for (const el of covered) el.inert = true;
    // Opened with a shortcut or from a notification, the focus was in something that is covered now — unless that is a dialog, which stays on top.
    if (!before?.closest('.nav-bar') && !document.querySelector('.modal-overlay')) ref.current?.focus({ preventScroll: true });
    return () => {
      for (const el of covered) el.inert = false;
      if (covered.length > 0 && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [ref, open]);
}

function Output({ entry }: { entry: HistoryEntry }) {
  const stdout = trimOutput(entry.stdoutPreview);
  const stderr = trimOutput(entry.stderrPreview);
  return (
    <div className="card-output-body" tabIndex={0} role="region" aria-label="Output">
      {stdout && <div className="stdout">{stdout}</div>}
      {stderr && <div className="stderr">{stderr}</div>}
      {!stdout && !stderr && <div className="plain">(no output)</div>}
    </div>
  );
}

function Run({ row, running, first, last }: { row: HistoryRow; running: boolean; first: boolean; last: boolean }) {
  const { entry, name, command, meta } = row;
  const asked = useHistoryStore().shown === entry.id;
  const [open, setOpen] = useState(asked);
  const [copied, setCopied] = useState(false);
  const [cantRerun, setCantRerun] = useState<string | null>(null);
  const headRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) headRef.current?.closest('.history-item')?.scrollIntoView({ block: 'nearest' }); // its buttons are at the end of the output
  }, [open]);

  const rerun = async () => setCantRerun(await rerunFromHistory(entry));
  async function copy() {
    await window.electronAPI.copyText(entry.command);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div className={['history-item rail-row', open && 'selected', first && 'rail-first', last && 'rail-last'].filter(Boolean).join(' ')}>
      <div className="rail-node"><StateIcon state={running ? 'running' : row.state} /></div>
      <div className="rail-main">
        <div className="history-line">
          <button type="button" ref={headRef} className="history-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <span className="history-name cut" data-tip-cut="">{name}</span>
            <span className="history-command mono cut" data-tip-cut="">{command}</span>
            <span className="history-meta">{running ? 'running' : meta}</span>
          </button>
          {!open && (
            <div className="card-hover-actions">
              <IconButton label="Run again" disabled={running} onClick={() => void rerun()}><RotateCcw /></IconButton>
              <IconButton label={copied ? 'Copied' : 'Copy command'} onClick={() => void copy()}>{copied ? <Check /> : <Copy />}</IconButton>
            </div>
          )}
        </div>
        {open && (
          <div className="history-body">
            <Output entry={entry} />
            <div className="history-actions">
              <button type="button" className="btn history-rerun" disabled={running} onClick={() => void rerun()}><RotateCcw /><span>{running ? 'Running…' : 'Run again'}</span></button>
              <button type="button" className="btn" onClick={() => void copy()}>{copied ? <Check /> : <Copy />}<span>{copied ? 'Copied' : 'Copy command'}</span></button>
              <button type="button" className="btn" onClick={() => { setOpen(false); headRef.current?.focus(); }}><X /><span>Hide output</span></button>
            </div>
          </div>
        )}
        {cantRerun && <div className="history-problem"><FieldError id={`rerun-${entry.id}`} message={cantRerun} /></div>}
      </div>
    </div>
  );
}

function countNote(total: number, shown: number, searching: boolean): string {
  if (searching) return `${shown} of ${total} runs`;
  if (total >= 100) return 'last 100 runs'; // main/storage/history.ts keeps no more
  return `${total} run${total === 1 ? '' : 's'}`;
}

function List({ rows }: { rows: HistoryRow[] }) {
  const { query, rerunning } = useHistoryStore();
  if (rows.length === 0) {
    return (
      <EmptyState icon={<Search size={26} />} title={`No runs match “${query.trim()}”`} text="Search looks at names, commands and output.">
        <button type="button" className="btn btn-outline" onClick={() => setHistoryQuery('')}><X /><span>Clear search</span></button>
      </EmptyState>
    );
  }
  return rows.map((row, i) => (
    <Fragment key={row.entry.id}>
      {row.heading && <h3 className="history-day">{row.heading}</h3>}
      <Run row={row} running={rerunning.includes(row.entry.id)} first={i === 0} last={i === rows.length - 1} />
    </Fragment>
  ));
}

export function HistoryScreen() {
  const { open, status, error, entries, query } = useHistoryStore();
  const [confirmClear, setConfirmClear] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const skipAnim = useScreenOpenAnimation(open);
  useSnippetsVersion(); // a snippet's name and expected exit code decide how its runs are shown
  useOnTop(ref, open);
  if (!open) return null;

  const hasRuns = status !== 'failed' && entries.length > 0;
  const rows = hasRuns ? historyRows(entries, state.snippets, query) : [];

  return (
    <>
      <Screen
        ref={ref}
        title="History"
        note={hasRuns ? countNote(entries.length, rows.length, query.trim() !== '') : ''}
        skipAnim={skipAnim}
        onBack={closeHistory}
        actions={hasRuns && <button type="button" className="btn" onClick={() => setConfirmClear(true)}><Trash2 /><span>Clear</span></button>}
      >
        {hasRuns && (
          <div className="screen-search">
            <input type="text" className="field-input" aria-label="Search the run history" placeholder="Search names, commands and output" autoComplete="off" spellCheck={false} value={query} onChange={(e) => setHistoryQuery(e.target.value)} />
          </div>
        )}
        <div className="screen-body history-list">
          {status === 'failed' && <CantRead what="the run history" text={error} onRetry={() => void loadHistory()} />}
          {status === 'ready' && !hasRuns && <EmptyState icon={<History size={26} />} title="No runs yet" text="Every run lands here with its output, including scheduled ones." />}
          {hasRuns && <List rows={rows} />}
        </div>
      </Screen>
      {confirmClear && (
        <ConfirmDialog
          title="Clear the run history?"
          text={`${entries.length === 1 ? 'The only run and its output' : `All ${entries.length} runs and their output`} will be deleted. This can’t be undone.`}
          confirmLabel="Clear history"
          cancelLabel="Keep it"
          onConfirm={() => { setConfirmClear(false); void clearHistory(); }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </>
  );
}
