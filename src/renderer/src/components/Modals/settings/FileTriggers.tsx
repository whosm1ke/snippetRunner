// FileTriggers.tsx — Settings → Automation: snippets that run when a file or folder changes.
import { useEffect, useState } from 'react';
import { FolderOpen, Trash2 } from 'lucide-react';
import type { Snippet, WatchTrigger } from '@shared/types';
import { snippetPlaceholders } from '@shared/placeholders';
import { FieldError } from '../../shared/FieldError';
import { FileOrFolderMenu } from '../../shared/FileOrFolderMenu';
import { InfoHint } from '../../shared/InfoHint';
import { SnippetPickerField } from '../../shared/SnippetPicker';
import { showToast } from '../../../lib/toast';
import { newId } from '../../../lib/utils';
import { state } from '../../../../modules/state';

function WatchTriggerRow({ trigger, missing, snippets, onChange, onRemove }: { trigger: WatchTrigger; missing: boolean; snippets: Snippet[]; onChange: (patch: Partial<WatchTrigger>) => void; onRemove: () => void }) {
  const targetSnippet = snippets.find((s) => s.id === trigger.snippetId);
  const placeholderNames = targetSnippet ? snippetPlaceholders(targetSnippet) : [];

  function setParamValue(name: string, value: string) {
    const next = { ...(trigger.paramValues || {}) };
    if (value) next[name] = value;
    else delete next[name];
    onChange({ paramValues: Object.keys(next).length > 0 ? next : null });
  }

  return (
    <div className="group-row watch-trigger-row">
      <div className="group-row-info">
        <label className="checkbox-row">
          <input type="checkbox" checked={trigger.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
          <span className="watch-trigger-path" title={trigger.path}>{trigger.path || '(no path chosen)'}</span>
        </label>
        <FieldError id={`watch-${trigger.id}`} message={missing ? 'This path does not exist any more, so nothing is being watched. Choose it again with the folder button.' : null} />
        <div className="watch-trigger-fields">
          <SnippetPickerField value={trigger.snippetId} onChange={(snippetId) => onChange({ snippetId })} snippets={snippets} label="Snippet to run" />
          {placeholderNames.length > 0 && (
            <div className="watch-trigger-params">
              <div className="watch-trigger-params-label">
                Fixed values
                <InfoHint text="Optional, per-placeholder — checked before falling back to a saved global variable of the same name." size={11} />
              </div>
              {placeholderNames.map((name) => (
                <div className="watch-trigger-param-row" key={name}>
                  <span className="watch-trigger-param-name">{`{{${name}}}`}</span>
                  <input
                    type="text"
                    className="field-input"
                    aria-label={`Fixed value for ${name}`}
                    placeholder="uses a global variable if left blank"
                    value={trigger.paramValues?.[name] || ''}
                    onChange={(e) => setParamValue(name, e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <FileOrFolderMenu
        onPick={async (kind) => {
          const res = await window.electronAPI.pickWatchPath(trigger.path || undefined, kind);
          if (res.ok && res.path) onChange({ path: res.path });
        }}
      >
        <button type="button" className="btn btn-small" title="Choose a file or folder">
          <FolderOpen size={12} />
        </button>
      </FileOrFolderMenu>
      <button type="button" className="btn btn-small btn-danger" title="Remove this trigger" onClick={onRemove}>
        <Trash2 size={12} />
      </button>
    </div>
  );
}

export function FileTriggers() {
  const [triggers, setTriggers] = useState<WatchTrigger[]>([]);
  const [unreadable, setUnreadable] = useState(false); // adding one now would replace the ones in the file

  useEffect(() => {
    window.electronAPI.getWatchTriggers().then(setTriggers, (err) => {
      console.error('Reading file-watch triggers failed:', err);
      setUnreadable(true);
    });
  }, []);

  // A watch on a path that isn't there fails without the user seeing it.
  // Checked again when the window gets focus: you go and restore the folder
  // in Explorer, and come back.
  const paths = triggers.map((t) => t.path).join('\n');
  const [missingPaths, setMissingPaths] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    async function check() {
      const all = Array.from(new Set(paths.split('\n').filter(Boolean)));
      const exists = await Promise.all(all.map((p) => window.electronAPI.pathExists(p)));
      if (!cancelled) setMissingPaths(all.filter((_, i) => !exists[i]));
    }
    void check();
    window.addEventListener('focus', check);
    return () => { cancelled = true; window.removeEventListener('focus', check); };
  }, [paths]);

  async function persist(next: WatchTrigger[]) {
    setTriggers(next);
    try {
      await window.electronAPI.saveWatchTriggers(next);
    } catch (err) {
      console.error('Saving file-watch triggers failed:', err);
      showToast('Not saved: the triggers file is read-only or in use. Change anything here to try again.', 'error');
    }
  }

  return (
    <div className="settings-section">
      <div className="settings-section-title">
        File-watch triggers <InfoHint text="Run a snippet automatically whenever a chosen file or folder changes — a rebuild-on-save, for example. See Settings → Help → &quot;File-watch triggers&quot; for debounce and placeholder-value details." />
      </div>
      {triggers.length > 0 && (
        <div className="groups-list" style={{ marginBottom: 8 }}>
          {triggers.map((t) => (
            <WatchTriggerRow
              key={t.id}
              trigger={t}
              missing={missingPaths.includes(t.path)}
              snippets={state.snippets as Snippet[]}
              onChange={(patch) => persist(triggers.map((x) => (x.id === t.id ? { ...x, ...patch } : x)))}
              onRemove={() => persist(triggers.filter((x) => x.id !== t.id))}
            />
          ))}
        </div>
      )}
      <FileOrFolderMenu
        onPick={async (kind) => {
          const res = await window.electronAPI.pickWatchPath(undefined, kind);
          if (!res.ok || !res.path) return;
          await persist([...triggers, { id: newId('watch'), path: res.path, snippetId: '', debounceMs: 800, enabled: true, paramValues: null }]);
        }}
      >
        <button type="button" className="btn btn-small" disabled={unreadable}>
          + Add file-watch trigger
        </button>
      </FileOrFolderMenu>
      <FieldError id="watchTriggers" message={unreadable ? 'Your triggers could not be read: the file is in use by another program or access is denied. Open this tab again to retry.' : null} />
    </div>
  );
}
