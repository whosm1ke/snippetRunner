// LibrariesPage.tsx — Settings → Shared snippets: lists of snippets kept in step
// with a file on the web (main/storage/libraries.ts).
import { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import type { Library, Snippet } from '@shared/types';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { FieldError } from '../../shared/FieldError';
import { IconButton } from '../../shared/IconButton';
import { StateIcon } from '../../shared/StateIcon';
import { errorText } from '../../../lib/errors';
import { emitSnippetsChanged } from '../../../lib/events';
import { showToast } from '../../../lib/toast';
import { timeAgo } from '../../../lib/utils';
import { state } from '../../../../modules/state';
import { CantRead } from '../CantRead';

/** Main passes on what Node says, and "connect ECONNREFUSED 10.0.0.5:443" is not for reading. */
function readable(error: string): string {
  if (/ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|socket hang up|closed before|timed out/.test(error)) return 'The server didn’t answer';
  if (/ENOTFOUND|EAI_AGAIN/.test(error)) return 'There is no server at this address, or this computer is offline';
  return error.replace(/\.$/, '');
}

const snippetCount = (n: number) => `${n} snippet${n === 1 ? '' : 's'}`;

type LibraryChange = { snippets?: Snippet[]; libraries: Library[] };

interface RowProps {
  library: Library;
  /** Shared by all rows: main rewrites the whole subscription list after each download, so removing one library while another syncs would bring it back. */
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onChanged: (result: LibraryChange) => void;
}

function LibraryRow({ library, busy, onBusy, onChanged }: RowProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const name = library.name || library.url;
  // Rows the library itself put in have ids of its own; a copy made by the user doesn't, and stays.
  const count = state.snippets.filter((s) => s.externalSource === library.url && s.id.startsWith('ext-')).length;

  async function sync() {
    onBusy(true);
    setSyncing(true);
    try {
      const res = await window.electronAPI.syncLibrary(library.id);
      if (res.ok) {
        setFailure(null);
        showToast(`Synced “${name}”: ${snippetCount(res.count)}`, 'success');
        onChanged(res);
      } else {
        setFailure(readable(res.error));
      }
    } finally {
      setSyncing(false);
      onBusy(false);
    }
  }

  async function remove() {
    setConfirmRemove(false);
    onBusy(true);
    try {
      onChanged(await window.electronAPI.removeLibrary(library.id));
      showToast(`Unsubscribed from “${name}”`);
    } finally {
      onBusy(false);
    }
  }

  const synced = library.lastSyncedAt !== null;
  return (
    <div className="library-row" role="group" aria-label={name}>
      {syncing ? <StateIcon state="running" label="Syncing" /> : failure ? <StateIcon state="error" label="Not synced" /> : <StateIcon state={synced ? 'ok' : 'idle'} label={synced ? 'Synced' : 'Not synced yet'} />}
      <div className="library-text">
        <div className="library-name">
          <strong className="cut" data-tip-cut="">{name}</strong>
          {name !== library.url && <span className="field-hint cut" data-tip-cut="">{library.url}</span>}
        </div>
        <div className="library-status" role="status">
          {failure ? `${failure}. Its snippets are kept as they were.` : synced ? `${snippetCount(library.lastSyncCount)}, updated ${timeAgo(library.lastSyncedAt)}` : 'not synced yet'}
        </div>
      </div>
      <button type="button" className="btn" disabled={busy} onClick={() => void sync()}>{failure ? <RotateCcw /> : <RefreshCw />}<span>{failure ? 'Try again' : 'Sync'}</span></button>
      <IconButton label="Unsubscribe" className="icon-btn-danger" disabled={busy} onClick={() => setConfirmRemove(true)}><Trash2 /></IconButton>
      {confirmRemove && (
        <ConfirmDialog
          title="Unsubscribe from these snippets?"
          text={count === 0 ? `None of your snippets come from “${name}”, so nothing else is deleted.` : `${snippetCount(count)} from “${name}” will be deleted, with any changes you made. Your own copies stay. This can’t be undone.`}
          confirmLabel="Unsubscribe"
          cancelLabel="Keep it"
          onConfirm={() => void remove()}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </div>
  );
}

export function LibrariesPage() {
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [cantRead, setCantRead] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); // adding, syncing or removing — one at a time, see LibraryRow

  function load() {
    window.electronAPI.getLibraries().then((l) => { setLibraries(l); setCantRead(null); }, (err) => setCantRead(errorText(err)));
  }
  useEffect(load, []);

  function applyChange(result: LibraryChange) {
    setLibraries(result.libraries);
    if (result.snippets) {
      state.snippets = result.snippets;
      emitSnippetsChanged();
    }
  }

  async function subscribe() {
    if (busy) return; // Enter in the field gets here even while the button is disabled
    if (!url.trim()) {
      setProblem('Enter the address first');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const res = await window.electronAPI.addLibrary(url.trim());
      if (res.ok) {
        showToast(`Subscribed: ${snippetCount(res.count)} added`, 'success');
        setUrl('');
        applyChange(res);
      } else {
        setProblem(`Not subscribed. ${readable(res.error)}.`);
      }
    } finally {
      setBusy(false);
    }
  }

  if (cantRead !== null) return <CantRead what="your subscriptions" text={cantRead} onRetry={load} />;

  return (
    <>
      <div>
        <label className="field-label" htmlFor="libraryUrl">Address of a JSON file with snippets</label>
        <div className="settings-line">
          <input
            type="text"
            id="libraryUrl"
            className="field-input"
            placeholder="https://example.com/team-snippets.json"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? 'libraryUrl-error' : undefined}
            value={url}
            onChange={(e) => { setUrl(e.target.value); setProblem(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') void subscribe(); }}
          />
          <button type="button" className="btn btn-primary library-subscribe" disabled={busy} onClick={() => void subscribe()}>Subscribe</button>
        </div>
        <FieldError id="libraryUrl" message={problem} />
      </div>
      {libraries.length > 0 && (
        <div>
          {libraries.map((l) => <LibraryRow key={l.id} library={l} busy={busy} onBusy={setBusy} onChanged={applyChange} />)}
        </div>
      )}
      <p className="field-hint">{libraries.length > 0 ? 'Unsubscribing deletes the snippets that came from there. Your own copies of them stay.' : 'For snippets a team shares: they are added to yours, and Sync brings in later changes.'}</p>
    </>
  );
}
