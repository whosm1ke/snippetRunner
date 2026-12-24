// FileTriggers.tsx — Settings → Automation: snippets that run when a file or
// folder changes (main/fileWatcher.ts).
import { useEffect, useState } from 'react';
import { Folder, Plus, Trash2 } from 'lucide-react';
import type { Snippet, WatchTrigger } from '@shared/types';
import { snippetPlaceholders } from '@shared/placeholders';
import { FileOrFolderMenu } from '../../shared/FileOrFolderMenu';
import { IconButton } from '../../shared/IconButton';
import { PathText } from '../../shared/PathText';
import { SnippetPickerField } from '../../shared/SnippetPicker';
import { errorText } from '../../../lib/errors';
import { showToast } from '../../../lib/toast';
import { newId } from '../../../lib/utils';
import { useSnippetsVersion } from '../../../store/useSnippetsVersion';
import { state } from '../../../../modules/state';
import { CantRead } from '../CantRead';

async function pickPath(kind: 'file' | 'folder', current?: string): Promise<string | null> {
  const res = await window.electronAPI.pickWatchPath(current, kind);
  return (res.ok && res.path) || null;
}

/** Which of `paths` aren't there. A watch on one of those fails without the user seeing it. */
export function useMissing(paths: string[]): string[] {
  const [missing, setMissing] = useState<string[]>([]);
  const joined = Array.from(new Set(paths.filter(Boolean))).join('\n');
  useEffect(() => {
    let cancelled = false;
    async function check() {
      const all = joined.split('\n').filter(Boolean);
      const exists = await Promise.all(all.map((p) => window.electronAPI.pathExists(p)));
      if (!cancelled) setMissing(all.filter((_, i) => !exists[i]));
    }
    void check();
    window.addEventListener('focus', check); // you go and restore the folder in Explorer, and come back
    return () => { cancelled = true; window.removeEventListener('focus', check); };
  }, [joined]);
  return missing;
}

function Row({ trigger, missing, snippets, onChange, onRemove }: { trigger: WatchTrigger; missing: boolean; snippets: Snippet[]; onChange: (patch: Partial<WatchTrigger>) => void; onRemove: () => void }) {
  const target = snippets.find((s) => s.id === trigger.snippetId);
  const names = target ? snippetPlaceholders(target) : [];
  const path = trigger.path || '(no path chosen)';

  function setValue(name: string, value: string) {
    const next = { ...trigger.paramValues };
    if (value) next[name] = value;
    else delete next[name];
    onChange({ paramValues: Object.keys(next).length > 0 ? next : null });
  }

  return (
    <div className="watch-row" role="group" aria-label={`When ${path} changes`}>
      <label className="checkbox-row watch-path">
        <input type="checkbox" checked={trigger.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
        <PathText path={path} className="mono" />
      </label>
      {missing && (
        <span className="watch-missing" data-tip="Nothing is watched: this path does not exist any more. Choose it again with the folder button.">
          <span className="status-dot warning" aria-hidden="true" />not found
          <span className="visually-hidden">: this path does not exist any more, so nothing is watched</span>
        </span>
      )}
      <div className="watch-target"><SnippetPickerField value={trigger.snippetId} onChange={(snippetId) => onChange({ snippetId })} snippets={snippets} label="Snippet to run" /></div>
      <FileOrFolderMenu onPick={async (kind) => { const picked = await pickPath(kind, trigger.path || undefined); if (picked) onChange({ path: picked }); }}>
        <IconButton label="Choose another path"><Folder /></IconButton>
      </FileOrFolderMenu>
      <IconButton label="Remove" className="icon-btn-danger" onClick={onRemove}><Trash2 /></IconButton>
      {names.length > 0 && (
        <div className="watch-values">
          {names.map((name) => (
            <label key={name}>
              <span className="field-label">Value for {name}</span>
              <input type="text" className="field-input" placeholder="From the variable with this name" value={trigger.paramValues?.[name] || ''} onChange={(e) => setValue(name, e.target.value)} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTriggers() {
  useSnippetsVersion();
  const [triggers, setTriggers] = useState<WatchTrigger[]>([]);
  const [cantRead, setCantRead] = useState<string | null>(null); // adding one now would replace the ones in the file
  const missing = useMissing(triggers.map((t) => t.path));

  function load() {
    window.electronAPI.getWatchTriggers().then((saved) => { setTriggers(saved); setCantRead(null); }, (err) => {
      console.error('Reading file-watch triggers failed:', err);
      setCantRead(errorText(err));
    });
  }
  useEffect(load, []);

  async function save(next: WatchTrigger[]) {
    setTriggers(next);
    try {
      await window.electronAPI.saveWatchTriggers(next);
    } catch (err) {
      console.error('Saving file-watch triggers failed:', err);
      showToast('Not saved: the triggers file is read-only or in use. Change anything here to try again.', 'error');
    }
  }

  return (
    <section aria-label="Run when a file changes">
      <div className="settings-line">
        <strong className="spacer">Run when a file changes</strong>
        <FileOrFolderMenu onPick={async (kind) => { const path = await pickPath(kind); if (path) await save([...triggers, { id: newId('watch'), path, snippetId: '', debounceMs: 800, enabled: true, paramValues: null }]); }}>
          <button type="button" className="btn" disabled={cantRead !== null}><Plus /><span>Watch a folder or file…</span></button>
        </FileOrFolderMenu>
      </div>
      {cantRead !== null && <CantRead what="what is watched" text={cantRead} onRetry={load} />}
      {triggers.map((t) => (
        <Row
          key={t.id}
          trigger={t}
          missing={missing.includes(t.path)}
          snippets={state.snippets}
          onChange={(patch) => void save(triggers.map((x) => (x.id === t.id ? { ...x, ...patch } : x)))}
          onRemove={() => void save(triggers.filter((x) => x.id !== t.id))}
        />
      ))}
    </section>
  );
}
