// HistoryDrawer.tsx — the run-history side panel: list, search, re-run,
// copy, clear. Ported from modules/history-drawer.js, now rendering its
// own full drawer markup (index.html no longer has a static #historyOverlay
// — see the migration plan's note on "React owns the whole overlay" for
// modals/drawers, as opposed to the inline-content pattern used for
// cards/tags/favorites).
import { useState } from 'react';
import { RotateCcw, Check, Copy, X, Terminal, ChevronDown } from 'lucide-react';
import type { HistoryEntry } from '@shared/types';
import { timeAgo } from '../../lib/utils';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { FieldError } from '../shared/FieldError';
import { useHistoryStore, closeHistory, clearHistory, rerunFromHistory, setHistoryQuery } from '../../store/useHistoryStore';

function HistoryItem({ entry }: { entry: HistoryEntry }) {
  const [copied, setCopied] = useState(false);
  // Output stays collapsed by default — a history list is meant to be
  // scanned quickly (name/time/status across many runs), and stdout/stderr
  // previews can run to thousands of characters each; showing every run's
  // full output unconditionally would make the list unreadable and force
  // pointless scrolling to see just a few entries at once.
  const [outputOpen, setOutputOpen] = useState(false);
  const hasOutput = Boolean(entry.stdoutPreview || entry.stderrPreview);
  const running = useHistoryStore().rerunning.includes(entry.id);
  const [cantRerun, setCantRerun] = useState<string | null>(null);
  const ok = entry.exitCode === 0;

  return (
    <div className="history-item">
      <div className="history-item-header">
        <span className={`status-dot ${ok ? 'ok' : 'error'}`} role="img" aria-label={ok ? 'Succeeded' : 'Failed'} />
        <span className="history-item-name">{entry.snippetName || 'Untitled'}</span>
        <span className="history-item-time">
          {ok ? '' : `exit code ${entry.exitCode} · `}
          {timeAgo(entry.startedAt)}
        </span>
      </div>
      <div className="history-item-command">{entry.command}</div>
      <div className="history-item-actions">
        <button type="button" className="btn" disabled={running} onClick={async () => setCantRerun(await rerunFromHistory(entry))}>
          <RotateCcw size={12} className={running ? 'spin' : undefined} />
          <span>{running ? 'Running…' : 'Re-run'}</span>
        </button>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await window.electronAPI.copyText(entry.command);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? (
            <>
              <Check size={13} />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy size={13} />
              <span>Copy</span>
            </>
          )}
        </button>
        {hasOutput && (
          <button type="button" className="btn" aria-expanded={outputOpen} onClick={() => setOutputOpen((v) => !v)}>
            <Terminal size={12} />
            <span>Output</span>
            <ChevronDown size={12} className={'history-output-chevron' + (outputOpen ? ' open' : '')} />
          </button>
        )}
      </div>
      <FieldError id={`rerun-${entry.id}`} message={cantRerun} />
      {outputOpen && hasOutput && (
        <div className="card-output history-item-output">
          <div className="card-output-body no-scrollbar">
            {entry.stdoutPreview && <div className="stdout">{entry.stdoutPreview}</div>}
            {entry.stderrPreview && <div className="stderr">{entry.stderrPreview}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export function HistoryDrawer() {
  const { open, status, entries, query } = useHistoryStore();
  const [confirmClear, setConfirmClear] = useState(false);
  if (!open) return null;

  const q = query.trim().toLowerCase();
  // Matches name/command AND the captured stdout/stderr preview, so e.g.
  // searching an error message or a hostname that appeared in output finds
  // the run even when the snippet's own name/command text doesn't mention it.
  const visible = q
    ? entries.filter((e) =>
        `${e.snippetName || ''} ${e.command || ''} ${e.stdoutPreview || ''} ${e.stderrPreview || ''}`.toLowerCase().includes(q),
      )
    : entries;
  const emptyText =
    status === 'loading' ? 'Loading…'
    : status === 'failed' ? 'The run history could not be read. Close this and open it again.'
    : entries.length === 0 ? 'Nothing has run yet. Every run will be listed here.'
    : `No run matches "${query.trim()}". The search looks at names, commands and output.`;

  return (
    <>
      <Dialog labelledBy="historyTitle" overlayClassName="drawer-overlay" className="drawer" returnToSearch onRequestClose={closeHistory} onEscape={closeHistory}>
        <div className="drawer-header">
          <h2 id="historyTitle">Run history</h2>
          <div className="drawer-header-actions">
            <button type="button" className="btn btn-ghost btn-danger" disabled={entries.length === 0} onClick={() => setConfirmClear(true)}>
              Clear
            </button>
            <button type="button" className="icon-btn" title="Close (Esc)" onClick={closeHistory}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="drawer-search-row">
          <input
            type="text"
            className="drawer-search"
            aria-label="Search run history"
            placeholder="Search history…"
            autoComplete="off"
            value={query}
            onChange={(e) => setHistoryQuery(e.target.value)}
          />
        </div>
        <div className="drawer-body no-scrollbar">
          {visible.length === 0 ? <div className="history-empty">{emptyText}</div> : visible.map((entry) => <HistoryItem key={entry.id} entry={entry} />)}
        </div>
      </Dialog>
      {confirmClear && (
        <ConfirmDialog
          title="Clear the run history?"
          text={`All ${entries.length} entries and their output will be deleted. This can't be undone.`}
          confirmLabel="Clear history"
          cancelLabel="Keep it"
          onConfirm={() => { setConfirmClear(false); void clearHistory(); }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </>
  );
}
