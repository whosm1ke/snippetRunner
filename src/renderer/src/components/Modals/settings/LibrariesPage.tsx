// LibrariesPage.tsx — Settings → Libraries: lists of snippets kept in step with an address on the web.
import { useEffect, useState } from 'react';
import { BookMarked, RefreshCw, Trash2 } from 'lucide-react';
import type { Library, Snippet } from '@shared/types';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { InfoHint } from '../../shared/InfoHint';
import { emitSnippetsChanged } from '../../../lib/events';
import { showToast } from '../../../lib/toast';
import { timeAgo } from '../../../lib/utils';
import { state } from '../../../../modules/state';

type LibraryChange = { snippets?: Snippet[]; libraries: Library[] };

/** `busy`/`onBusy` are shared by all rows: main rewrites the whole subscription list after each download, so removing one library while another syncs would bring it back. */
function LibraryRow({ library, busy, onBusy, onChanged }: { library: Library; busy: boolean; onBusy: (busy: boolean) => void; onChanged: (result: LibraryChange) => void }) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const name = library.name || library.url;
  const count = (state.snippets as Snippet[]).filter((s) => s.externalSource === library.url).length;

  async function sync() {
    onBusy(true);
    try {
      const res = await window.electronAPI.syncLibrary(library.id);
      if (res.ok) {
        showToast(`Synced "${name}" — ${res.count} snippet(s)`);
        onChanged(res);
      } else {
        showToast(`"${name}" was not synced: ${res.error}`, 'error');
      }
    } finally {
      onBusy(false);
    }
  }

  async function remove() {
    setConfirmRemove(false);
    onBusy(true);
    try {
      onChanged(await window.electronAPI.removeLibrary(library.id));
      showToast(`Removed "${name}" and its snippets`);
    } finally {
      onBusy(false);
    }
  }

  return (
    <div className="group-row">
      <div className="group-row-info">
        <div className="group-row-name">
          <BookMarked size={13} /> {name}
        </div>
        <div className="group-row-count">
          {library.url} · {library.lastSyncedAt ? `synced ${timeAgo(library.lastSyncedAt)} — ${library.lastSyncCount} snippet(s)` : 'never synced'}
        </div>
      </div>
      <button type="button" className="btn btn-small" disabled={busy} onClick={sync}>
        <RefreshCw size={12} />
        <span>Sync</span>
      </button>
      <button type="button" className="btn btn-small btn-danger" title="Unsubscribe and remove its snippets" disabled={busy} onClick={() => setConfirmRemove(true)}>
        <Trash2 size={12} />
      </button>
      {confirmRemove && (
        <ConfirmDialog
          title="Unsubscribe from this library?"
          text={`The ${count} snippet(s) from "${name}" will be deleted, with any changes you made to them. This can't be undone.`}
          confirmLabel="Unsubscribe"
          cancelLabel="Keep it"
          onConfirm={remove}
          onCancel={() => setConfirmRemove(false)}
        />
      )}
    </div>
  );
}

export function LibrariesPage() {
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false); // adding, syncing or removing — one at a time, see LibraryRow

  useEffect(() => {
    window.electronAPI.getLibraries().then(setLibraries);
  }, []);

  function applyChange(result: LibraryChange) {
    setLibraries(result.libraries);
    if (result.snippets) {
      state.snippets = result.snippets;
      emitSnippetsChanged();
    }
  }

  async function add() {
    if (!url.trim() || busy) return; // Enter in the field gets here even while the button is disabled
    setBusy(true);
    try {
      const res = await window.electronAPI.addLibrary(url.trim());
      if (res.ok) {
        showToast(`Subscribed — pulled in ${res.count} snippet(s)`);
        setUrl('');
        applyChange(res);
      } else {
        showToast(`Not subscribed: ${res.error}`, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">
        Shared libraries <InfoHint text="Subscribe to a URL serving a JSON array of snippets (same shape as an exported snippets file) — merged in read-mostly, tagged with where they came from, refreshed on demand. Removing a subscription removes the snippets it added, too. See Settings → Help → &quot;Libraries&quot; for the full walkthrough." />
      </div>
      <div className="hotkey-row">
        <input
          type="text"
          className="field-input hotkey-input"
          aria-label="Library URL"
          placeholder="https://example.com/team-snippets.json"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
        />
        <button type="button" className="btn btn-small" disabled={busy} onClick={add}>
          Subscribe
        </button>
      </div>
      {libraries.length > 0 && (
        <div className="groups-list" style={{ marginTop: 10 }}>
          {libraries.map((l) => (
            <LibraryRow key={l.id} library={l} busy={busy} onBusy={setBusy} onChanged={applyChange} />
          ))}
        </div>
      )}
    </div>
  );
}
