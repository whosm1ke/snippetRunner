// SettingsModal.tsx — Appearance / Behavior / Updates / Data settings.
// Ported from modules/settings-modal.js. Appearance fields now come from
// useUiStore.ts (a real Zustand store — see that file's header comment on
// why this was deferred to here rather than done alongside appearance.ts
// in Phase 6: Settings is this data's one and only writer). The hotkey
// recorder is its own component, HotkeyField.tsx.
import { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Check, RefreshCw, Trash2, BookMarked, FolderOpen, Palette, SlidersHorizontal, Webhook, Database, HelpCircle } from 'lucide-react';
import type { TriggerConfig, Library, WatchTrigger, Snippet } from '@shared/types';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { FieldError } from '../shared/FieldError';
import { FileOrFolderMenu } from '../shared/FileOrFolderMenu';
import { snippetPlaceholders } from '@shared/placeholders';
import { SnippetPickerField } from '../shared/SnippetPicker';
import { InfoHint } from '../shared/InfoHint';
import { newId } from '../../lib/utils';
import { useUiStore, type Theme, type Density } from '../../store/useUiStore';
import { useSettingsStore, closeSettings, type SettingsCategory } from '../../store/useSettingsStore';
import { playTone } from '../../lib/appearance';
import { showToast } from '../../lib/toast';
import { state } from '../../../modules/state';
import { emitSnippetsChanged } from '../../lib/events';
import { openVariables } from '../../store/useVariablesStore';
import { timeAgo } from '../../lib/utils';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { HotkeyField } from './HotkeyField';

const ACCENT_PRESETS = ['#6e8bff', '#8a63f2', '#ff6bcb', '#ff6b6b', '#f5a623', '#e0c341', '#4bd08b', '#3fc7c7'];

function SegmentedControl<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.value} className={'segmented-btn' + (value === o.value ? ' active' : '')} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function AppearanceSection() {
  const ui = useUiStore();
  return (
    <div className="settings-section">
      <div className="settings-section-title">Appearance</div>

      <label className="field-label">Theme</label>
      <SegmentedControl
        label="Theme"
        value={ui.theme}
        onChange={ui.setTheme}
        options={
          [
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ] as { value: Theme; label: string }[]
        }
      />

      <label className="field-label">Accent color</label>
      <div className="swatch-row">
        {ACCENT_PRESETS.map((hex) => (
          <button
            type="button"
            key={hex}
            className={'color-swatch' + (ui.accentColor === hex ? ' active' : '')}
            style={{ background: hex }}
            title={hex}
            aria-label={`Accent color ${hex}`}
            aria-pressed={ui.accentColor === hex}
            onClick={() => ui.setAccentColor(hex)}
          />
        ))}
      </div>
      <div className="accent-custom-row">
        <input type="color" className="color-input" aria-label="Custom accent color" value={ui.accentColor || '#6e8bff'} onChange={(e) => ui.setAccentColor(e.target.value)} />
        <span className="field-hint">Custom</span>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => ui.setAccentColor(null)}>
          Reset
        </button>
      </div>

      <label className="field-label">Density</label>
      <SegmentedControl
        label="Density"
        value={ui.density}
        onChange={ui.setDensity}
        options={
          [
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'spacious', label: 'Spacious' },
          ] as { value: Density; label: string }[]
        }
      />

      <label className="field-label" htmlFor="blurSlider">
        Background blur <span className="field-hint">{ui.blur}px</span>
      </label>
      <input type="range" id="blurSlider" className="slider" min={0} max={40} step={2} value={ui.blur} onChange={(e) => ui.setBlur(Number(e.target.value))} />

      <label className="field-label" htmlFor="scaleSlider">
        UI scale <span className="field-hint">{ui.uiScale}%</span>
      </label>
      <input type="range" id="scaleSlider" className="slider" min={85} max={125} step={5} value={ui.uiScale} onChange={(e) => ui.setUiScale(Number(e.target.value))} />
    </div>
  );
}

function BehaviorSection() {
  const ui = useUiStore();
  return (
    <div className="settings-section">
      <div className="settings-section-title">Behavior</div>

      <HotkeyField />

      <label className="checkbox-row" htmlFor="soundToggle">
        <input
          type="checkbox"
          id="soundToggle"
          checked={ui.soundEnabled}
          onChange={(e) => {
            ui.setSoundEnabled(e.target.checked);
            if (e.target.checked) playTone(true);
          }}
        />
        <span>Play a sound when a command finishes</span>
      </label>

      <label className="checkbox-row" htmlFor="notificationsToggle">
        <input
          type="checkbox"
          id="notificationsToggle"
          checked={ui.notificationsEnabled}
          onChange={(e) => {
            ui.setNotificationsEnabled(e.target.checked);
            if (e.target.checked && typeof Notification !== 'undefined' && Notification.permission === 'default') {
              Notification.requestPermission();
            }
          }}
        />
        <span>Show a desktop notification when a command finishes in the background</span>
      </label>

      <label className="checkbox-row" htmlFor="devModeToggle" title="Show the exact command/args sent to the OS for each run">
        <input type="checkbox" id="devModeToggle" checked={ui.devModeEnabled} onChange={(e) => ui.setDevModeEnabled(e.target.checked)} />
        <span>Developer mode</span>
      </label>
    </div>
  );
}

function UpdatesSection() {
  const { updateStatus } = useSettingsStore();
  const [version, setVersion] = useState('—');

  useEffect(() => {
    window.electronAPI.getAppVersion().then(setVersion);
  }, []);

  const { status: kind, message, version: updateVersion, percent } = updateStatus;
  const statusText =
    {
      idle: '',
      checking: 'Checking…',
      'not-available': "You're up to date.",
      available: `Update available — v${updateVersion}`,
      downloading: `Downloading… ${percent}%`,
      downloaded: `Update ready — v${updateVersion}. Restart to install.`,
      error: `Update check failed: ${message}`,
      unsupported: message,
    }[kind] || '';

  return (
    <div className="settings-section">
      <div className="settings-section-title">Updates</div>
      <p className="field-hint">
        Version <span>{version}</span>
      </p>
      <div className="update-row">
        <button
          type="button"
          id="checkUpdateBtn"
          className="btn btn-small"
          disabled={kind === 'checking' || kind === 'downloading' || kind === 'unsupported'}
          onClick={() => window.electronAPI.checkForUpdates()}
        >
          Check for updates
        </button>
        <span className="field-hint">{statusText}</span>
      </div>
      {kind === 'downloading' && (
        <div className="update-progress-row">
          <div className="update-progress-bar">
            <div className="update-progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}
      <div className="modal-actions modal-actions-left">
        {kind === 'available' && (
          <button type="button" id="downloadUpdateBtn" className="btn btn-primary btn-small" onClick={() => window.electronAPI.downloadUpdate()}>
            Download update
          </button>
        )}
        {kind === 'downloaded' && (
          <button type="button" id="restartUpdateBtn" className="btn btn-primary btn-small" onClick={() => window.electronAPI.quitAndInstall()}>
            Restart &amp; install
          </button>
        )}
      </div>
    </div>
  );
}

function TriggersSection() {
  const [config, setConfig] = useState<(TriggerConfig & { running: boolean }) | null>(null);
  const [portInput, setPortInput] = useState('');
  const [portProblem, setPortProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);

  useEffect(() => {
    window.electronAPI.getTriggerConfig().then((c) => { setConfig(c); setPortInput(String(c.port)); });
  }, []);

  if (!config) return null;

  async function apply(patch: { enabled?: boolean; port?: number }) {
    setBusy(true);
    try {
      let next = await window.electronAPI.setTriggerConfig(patch);
      if (next.enabled) {
        // Whether the port was free is known only once the server has tried to
        // open it — the first answer said "running" for a port in use.
        await new Promise((resolve) => setTimeout(resolve, 400));
        next = await window.electronAPI.getTriggerConfig();
      }
      setConfig(next);
      return next;
    } finally {
      setBusy(false);
    }
  }

  async function toggle(enabled: boolean) {
    const next = await apply({ enabled });
    if (!next.enabled) showToast('Trigger server stopped');
    else if (next.running) showToast(`Trigger server listening on 127.0.0.1:${next.port}`);
  }

  async function savePort() {
    const port = Number(portInput);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setPortProblem('Enter a whole number from 1024 to 65535');
      return;
    }
    setPortProblem(null);
    const next = await apply({ port });
    setPortInput(String(next.port));
    if (!next.enabled) showToast(`Port ${next.port} saved — it is used once you enable the trigger server`);
    else if (next.running) showToast(`Trigger server now on 127.0.0.1:${next.port}`);
  }

  const notRunning = config.enabled && !config.running;
  const portMessage =
    portProblem ?? (notRunning ? `The trigger server is not running: port ${config.port} could not be opened, most likely because another program uses it. Enter another port and click Save.` : null);
  const exampleUrl = `http://127.0.0.1:${config.port}/run/<snippetId>?token=${config.token}`;

  return (
    <div className="settings-section">
      <div className="settings-section-title">
        Triggers <InfoHint text="Run a snippet — or a whole saved Group — from outside the launcher with a local HTTP call. Loopback-only; never reachable over the network. See Settings → Help → &quot;HTTP triggers&quot; for the full request/response shapes." />
      </div>

      <label className="checkbox-row" htmlFor="triggerEnabledToggle">
        <input id="triggerEnabledToggle" type="checkbox" checked={config.enabled} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
        <span>
          Enable the trigger server{' '}
          {config.enabled && !busy && <span className="field-hint">({config.running ? 'running' : 'not running — see the port below'})</span>}
        </span>
      </label>

      <label className="field-label" htmlFor="triggerPortInput">Port</label>
      <div className="hotkey-row">
        <input
          id="triggerPortInput"
          type="number"
          className={'field-input hotkey-input' + (portMessage ? ' field-invalid' : '')}
          min={1024}
          max={65535}
          aria-invalid={portMessage ? true : undefined}
          aria-describedby={portMessage ? 'triggerPortInput-error' : undefined}
          value={portInput}
          onChange={(e) => { setPortInput(e.target.value); setPortProblem(null); }}
        />
        <button type="button" className="btn btn-small" disabled={busy} onClick={savePort}>
          Save
        </button>
      </div>
      <FieldError id="triggerPortInput" message={portMessage} />

      <label className="field-label">Token</label>
      <div className="hotkey-row">
        <input type="text" className="field-input hotkey-input" readOnly aria-label="Trigger token" value={config.token} />
        <button
          type="button"
          className="btn btn-small"
          title="Copy token"
          onClick={async () => {
            await window.electronAPI.copyText(config.token);
            setTokenCopied(true);
            setTimeout(() => setTokenCopied(false), 1200);
          }}
        >
          {tokenCopied ? <Check size={13} /> : <Copy size={13} />}
        </button>
        <button
          type="button"
          className="btn btn-small"
          title="Generate a new token (invalidates the old one immediately)"
          onClick={async () => {
            const next = await window.electronAPI.regenerateTriggerToken();
            setConfig(next);
            showToast('New trigger token generated — update anything using the old one');
          }}
        >
          <RefreshCw size={13} />
        </button>
      </div>

      <label className="field-label">Example</label>
      <div className="hotkey-row">
        <input type="text" className="field-input hotkey-input" readOnly aria-label="Example trigger URL" value={exampleUrl} />
        <button
          type="button"
          className="btn btn-small"
          title="Copy example URL"
          onClick={async () => {
            await window.electronAPI.copyText(exampleUrl);
            setUrlCopied(true);
            setTimeout(() => setUrlCopied(false), 1200);
          }}
        >
          {urlCopied ? <Check size={13} /> : <Copy size={13} />}
        </button>
      </div>
      <p className="field-hint">
        <code>POST</code> that URL with a real snippet id in place of <code>&lt;snippetId&gt;</code> (copy it from the snippet's Details
        panel), or <code>POST .../run-group/&lt;groupId&gt;</code> to trigger a whole saved Group instead — see Settings → Help →
        "HTTP triggers" for the full request/response shapes (query params, JSON body, group runs).
      </p>
    </div>
  );
}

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

function LibrariesSection() {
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

function WatchTriggersSection() {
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

function DataSection() {
  const [launchOnStartup, setLaunchOnStartup] = useState(false);

  useEffect(() => {
    window.electronAPI.getLaunchOnStartup().then(setLaunchOnStartup);
  }, []);

  return (
    <div className="settings-section">
      <div className="settings-section-title">Data</div>

      <label className="checkbox-row" htmlFor="launchOnStartupToggle">
        <input
          type="checkbox"
          id="launchOnStartupToggle"
          checked={launchOnStartup}
          onChange={async (e) => {
            const enabled = await window.electronAPI.setLaunchOnStartup(e.target.checked);
            setLaunchOnStartup(enabled);
            showToast(enabled ? 'Will launch at Windows startup' : 'Removed from Windows startup');
          }}
        />
        <span>Launch Snippet Runner at Windows startup</span>
      </label>

      <div className="modal-actions modal-actions-left">
        <button type="button" className="btn" onClick={openVariables}>
          Manage variables…
        </button>
        <button
          type="button"
          id="exportBtn"
          className="btn"
          onClick={async () => {
            const res = await window.electronAPI.exportSnippets();
            if (res.ok) showToast(`Exported to ${res.filePath}`);
            else if (res.error) showToast(res.error, 'error');
          }}
        >
          Export snippets…
        </button>
        <button
          type="button"
          id="importBtn"
          className="btn"
          onClick={async () => {
            const res = await window.electronAPI.importSnippets();
            if (res.ok) {
              state.snippets = res.snippets;
              emitSnippetsChanged();
              showToast(`Imported ${res.importedCount} snippet(s)`);
            } else if (res.error) {
              showToast(res.error, 'error');
            }
          }}
        >
          Import snippets…
        </button>
      </div>
    </div>
  );
}

interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

// The actual documentation solution item #5 asked for, beyond a tooltip on
// each control: one place gathering what every non-obvious feature does and
// the exact steps to turn it on, written against the real button/menu labels
// so it stays a literal walkthrough rather than a vague description. Kept as
// data (not JSX) so an accordion can render every topic identically instead
// of hand-writing the same <details> markup ten times over.
const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'groups',
    title: 'Groups',
    summary: 'Save a set of snippets once, then run them all together on demand — no reselecting every time.',
    steps: [
      'Open Groups from the header icon (or "Open Groups" in the command palette, Ctrl+K).',
      'Click "+ New group", give it a name and an optional description.',
      'Check every snippet that belongs in the group — use the filter box above the list if you have more than a handful.',
      'Save. The card now shows which snippets are in it and a Run/Edit/Duplicate row.',
      'Click "Run" — pick sequential or parallel and hit go, same run-configuration screen a manual batch run uses.',
    ],
  },
  {
    id: 'pipelines',
    title: 'Pipelines',
    summary: 'A branching graph of existing snippets — run different steps depending on whether the previous one succeeded.',
    steps: [
      'Open Pipelines from the header icon, "+ New pipeline".',
      'Use the toolbar\'s left group (Snippet / Delay / Gate / Sub-pipeline) to place steps on the canvas.',
      'Drag from a step\'s right-hand dot onto another step\'s left-hand dot to connect them — or select a step and use "Connect to…" in the inspector if a precise drag is fiddly.',
      'Click a connection\'s pill label to choose its condition (success / failure / always / exit code / output contains).',
      'Click a step to open the inspector: "Change step…" swaps its snippet, "Edit snippet…" opens that snippet\'s own settings directly, "Duplicate" copies it.',
      'Use "Auto-arrange" to lay everything out neatly, then Run — the canvas stays open and paints each step\'s live status as it runs.',
      'Optional: the toolbar\'s "Settings" button lets the whole pipeline run on its own schedule, and caps how many branches run at once.',
    ],
  },
  {
    id: 'variables',
    title: 'Global variables',
    summary: 'Give a value a name once, and it pre-fills any {{name}} placeholder that matches, across every snippet.',
    steps: [
      'Open Settings → Data → "Manage variables…".',
      'Click "+ Add variable", type a name (matching the {{name}} used inside a snippet) and its value.',
      'Toggle the eye icon to mark it secret — its value is then encrypted at rest and hidden in the UI.',
      'Toggle the link icon to compute the value by running a snippet instead of typing it by hand — pick a source snippet and whether it refreshes manually or on an interval.',
      'From now on, running any snippet with a matching {{name}} pre-fills it automatically — including unattended runs (scheduled, triggered, file-watch, pipeline steps), which resolve against these same saved variables instead of failing.',
    ],
  },
  {
    id: 'schedule',
    title: 'Scheduling a snippet, pipeline, or group',
    summary: 'Run a snippet, a whole pipeline, or a whole group automatically on an interval, daily at a set time, or on a cron expression.',
    steps: [
      'Snippet: open its editor, turn on "Run on a schedule". Pipeline: open it, click the toolbar\'s "Settings" button, turn on "Run this whole pipeline on a schedule". Group: open it, click the header\'s "Schedule" button, turn on "Run every snippet in this group on a schedule".',
      'Pick Interval / Daily / Cron and fill in its one field, same control everywhere.',
      'Save — the Schedule screen (header icon) now lists it under its own tab (Snippets / Pipelines / Groups), soonest-due first, with an Edit action (and, for snippets and groups, a "Run now" action too).',
      'An unresolved {{placeholder}} anywhere in a scheduled run — a snippet\'s own, a pipeline step\'s, or a group member\'s — pulls its value from a matching saved global variable instead of failing — see "Global variables" above. A snippet\'s own schedule can also have fixed values, set right under the schedule.',
      'A pipeline\'s "gate" node always auto-skips on a scheduled run — there\'s nowhere to ask for manual approval unattended.',
    ],
  },
  {
    id: 'triggers',
    title: 'HTTP triggers',
    summary: 'Run a snippet from outside the launcher — a scheduled task, a CI job, another script — with a local HTTP call.',
    steps: [
      'Settings → Automation → enable the trigger server.',
      'Copy the token (and the example URL, prefilled with the port and token).',
      'POST that URL with a real snippet id in place of <snippetId> — copy the id from the snippet\'s Details panel.',
      'To fill in {{placeholder}}s for that one call specifically (without saving a global variable): add them as extra query params, e.g. ...&target=prod — anything besides token is treated as a placeholder value.',
      'Or send a JSON body instead: POST with Content-Type: application/json and a body of {"values": {"target": "prod"}} (a plain {"target": "prod"} body works too).',
      'Query params and a JSON body can be combined — the JSON body wins if the same name appears in both. Still falls back to a saved global variable for any name neither one sets.',
      'To run a whole Group instead of one snippet: POST to .../run-group/<groupId> (copy the id from the group\'s editor) — every member snippet runs, one aggregate notification and JSON response covers the whole group.',
      'A group run\'s JSON body values are nested one level deeper, keyed by snippet id: {"values": {"<snippetId>": {"target": "prod"}, "<otherSnippetId>": {"count": "3"}}} — query params still apply to every snippet in the group that has a matching placeholder name.',
      'The response lists a per-snippet result (ok/exitCode, or skipped with the missing names) — status 200 if every member ran cleanly, 207 if any one was skipped or failed.',
      'Loopback-only by design (127.0.0.1) — never reachable from another machine.',
    ],
  },
  {
    id: 'file-watch',
    title: 'File-watch triggers',
    summary: 'Run a snippet automatically whenever a chosen file or folder changes — a rebuild-on-save, for example.',
    steps: [
      'Settings → Automation → "+ Add file-watch trigger", choose a file or a folder (a folder is watched with everything in it).',
      'Pick which snippet to run when that path changes, using the same snippet picker every other "pick a snippet" field uses.',
      'Several changes in quick succession (a build tool writing many files at once, for example) cause one run, not one each.',
      'Like every other unattended path, an unresolved {{placeholder}} is filled from a saved global variable rather than failing the run.',
    ],
  },
  {
    id: 'background',
    title: 'Background / long-running processes',
    summary: 'Start/Stop/Restart controls instead of Run — for dev servers, `docker compose up`, `tail -f`, watchers.',
    steps: [
      'In a snippet\'s editor (single-command only), turn on "Run as a background process".',
      'Its card now shows Start/Stop instead of Run, streaming live output as it happens.',
      'Turn on "Restart automatically if it crashes" if the process should recover itself (capped at 5 restarts before giving up).',
      'Stopping — or quitting the app — always kills the whole process tree, not just the top-level shell, so nothing keeps running invisibly.',
    ],
  },
  {
    id: 'templates',
    title: 'Generate variants (templates)',
    summary: 'Turn one parameterized snippet into several concrete copies at once, instead of running it once per value by hand.',
    steps: [
      'Right-click a snippet that has at least one {{placeholder}} → "Generate variants…".',
      'If it has more than one, pick the placeholder to vary, then enter one value per line.',
      'Check the count, then click "Generate" — each value becomes its own real snippet. Other placeholders stay, to be filled in when you run it.',
    ],
  },
  {
    id: 'libraries',
    title: 'Libraries',
    summary: 'Subscribe to a snippet feed hosted elsewhere and keep a local copy in sync.',
    steps: [
      'Settings → Libraries → paste the feed URL, subscribe.',
      'Its snippets appear in your list with a small badge marking where they came from.',
      'Re-sync anytime to pull in changes — pins/run counts/last-run on existing rows are kept, only the content updates.',
      'Removing a subscription deletes every snippet that still traces back to it.',
    ],
  },
  {
    id: 'batch',
    title: 'Batch runs & select mode',
    summary: 'Run several snippets together without saving them as a Group first.',
    steps: [
      'Click the checkmark icon in the header to enter select mode, then check the snippets you want.',
      'Click "Configure & run…" in the bar that appears — same order/mode screen a Group\'s "Run" uses.',
      'A parameterized snippet with nothing to fill it in is skipped and marked as such, not run with broken text.',
    ],
  },
  {
    id: 'health',
    title: 'Health',
    summary: 'A read-only scan for problems that only show up once you actually run something: broken working directories, dangling run-before/run-after links, and snippets whose last run failed.',
    steps: [
      'Open Health from the header icon (or the command palette).',
      'Each flagged snippet lists what\'s wrong, with "Details" and "Fix…" (opens its editor) actions right on the row.',
      'Click "Rescan" any time — Health never changes anything on its own, it only surfaces what\'s worth a look.',
    ],
  },
  {
    id: 'command-palette',
    title: 'Command palette',
    summary: 'Ctrl+K from anywhere in the launcher — fuzzy-run any snippet by name/tag/command, or jump straight to any other screen.',
    steps: [
      'Press Ctrl+K.',
      'Type part of a snippet\'s name, tag, or command (typos included), or type a screen\'s name ("groups", "pipelines", "health", "schedule", "settings", "help", …) to jump straight to it.',
      'Enter (or a click) runs the selected snippet immediately, same as its card\'s Run button — a parameterized one opens the editor instead, since there\'s no card here to show the inline form on.',
    ],
  },
  {
    id: 'terminal-history',
    title: 'Import from terminal history',
    summary: 'Turn commands you already typed into PowerShell or Git Bash into a saved snippet, instead of retyping them.',
    steps: [
      'Open "Import from terminal history" from the header icon.',
      'Check off one or more lines — several become an ordered multi-step sequence, in the order you originally typed them.',
      '"Create snippet" saves it as-is; "Create & edit…" drops you into the full editor first to add a tag, working directory, and so on.',
    ],
  },
  {
    id: 'captures',
    title: 'Capture output into a variable',
    summary: 'Pull a value straight out of a run\'s output into a global variable — the next snippet using {{that name}} gets it automatically.',
    steps: [
      'In a snippet\'s editor, under "Capture from output", click "+ Add capture".',
      'Name the variable to write, and a regex to extract the value — group 1 if the pattern has one, the whole match otherwise.',
      'Every run (manual or unattended) re-extracts and updates that global variable — a capture never touches an existing variable\'s "secret" flag either way.',
    ],
  },
  {
    id: 'assertions',
    title: 'Assertions (expect exit code / output contains)',
    summary: 'Mark a run as failed even when the shell itself exited 0 — useful for a health-check-style command where "ran without error" isn\'t the same as "passed".',
    steps: [
      'In a snippet\'s editor, fill in "Expect exit code" and/or "Expect output contains".',
      'After the run, the result is checked against both — a mismatch shows as a failure, called out separately from the shell\'s own exit code.',
      'Leave both blank for the plain default (exit code 0 = success).',
    ],
  },
  {
    id: 'env-vars',
    title: 'Per-snippet environment variables',
    summary: 'Set environment variables for just one snippet\'s own run, without touching your system-wide environment.',
    steps: [
      'In a snippet\'s editor, under "Environment variables", click "+ Add variable".',
      'Fill in KEY and value — up to 20 pairs, merged on top of the normal environment for that run only.',
    ],
  },
  {
    id: 'run-chaining',
    title: 'Run-before / run-after chaining',
    summary: 'Chain two snippets directly, without building a whole Pipeline for something this simple.',
    steps: [
      '"Run after this one" (in a snippet\'s editor) picks a snippet to auto-run once this one succeeds.',
      '"Run before this one" picks a snippet that always runs first, skipped if it fails.',
      'A chain that would loop back on itself is refused at save time. For branching on success vs. failure specifically, reach for a Pipeline instead — see "Pipelines" above.',
    ],
  },
  {
    id: 'ssh',
    title: 'Running a command over SSH',
    summary: 'Run a snippet on a remote host instead of this machine, using Windows\' own built-in OpenSSH client.',
    steps: [
      'In a snippet\'s editor, set Shell to "SSH".',
      'Fill in Host, Port (default 22), Username, and optionally an identity file — leave the identity file blank to fall back to ssh\'s own default/agent.',
      'The snippet\'s "Working directory" still applies — it\'s folded into the remote command as a `cd`, since a local working directory has no meaning for a process that isn\'t running on this machine.',
    ],
  },
  {
    id: 'run-history',
    title: 'Run history & search',
    summary: 'Every run — single, sequence, scheduled, batch, pipeline, or triggered — is logged, up to the last 100, searchable by name, command text, or captured output.',
    steps: [
      'Open run history from the header icon (or Ctrl+H).',
      'Search matches name, command text, AND output — not just what\'s visible in the list.',
      'Expand a row to see its full output.',
    ],
  },
  {
    id: 'details',
    title: 'A snippet\'s Details panel',
    summary: 'The small "i" icon on a card — dependencies, schedule, which groups/pipelines it\'s used in, run stats, and its id.',
    steps: [
      'Click the small info icon on a card.',
      'Copy its Snippet ID from the Stats section — that\'s what an external HTTP trigger URL needs (see "HTTP triggers" above).',
      'Every run-before/run-after/group/pipeline link shown here is clickable, straight into that other snippet/group/pipeline.',
    ],
  },
  {
    id: 'copy-as',
    title: '"Copy as…" (Markdown / one-liner)',
    summary: 'Copy a snippet in a different shape than its own command text — for pasting into a chat or docs, or a script that needs it as a single line.',
    steps: [
      'Click the small caret next to a card\'s Copy button.',
      '"Copy as Markdown" wraps it in a fenced code block, language-tagged by its shell.',
      '"Copy as one-liner" joins every step of a multi-step snippet with `;` into a single line.',
    ],
  },
  {
    id: 'card-actions',
    title: 'Pin, duplicate & manual reorder',
    summary: 'Quick per-card actions beyond Run, for keeping your most-used snippets fastest to reach.',
    steps: [
      'The star icon (or Ctrl+P on the selected card) pins a snippet to the top and the Favorites bar.',
      'Ctrl+D duplicates the selected card.',
      'Set sort order to "Pinned first" (the dropdown next to the tag filters) to drag cards into your own order via the small handle on the left of each card — only available with no active search, tag filter, or grouping.',
    ],
  },
  {
    id: 'undo-delete',
    title: 'Undoing a delete',
    summary: 'Deleting a snippet isn\'t final for as long as its toast is still on screen.',
    steps: [
      'Click Delete on a card (or its context menu).',
      'Click "Undo" on the toast that appears — it restores the exact same snippet at the exact same position.',
    ],
  },
  {
    id: 'hotkey',
    title: 'Custom global hotkey',
    summary: 'Change the keyboard shortcut that shows/hides the launcher from anywhere in Windows.',
    steps: [
      'Settings → Behavior → click the "Global hotkey" field, press the combination you want, click Save.',
      'If it\'s already claimed by another app, you\'re told and the previous one stays active — you\'re never left without a working hotkey.',
    ],
  },
  {
    id: 'dev-mode',
    title: 'Developer mode',
    summary: 'Shows exactly what this app actually handed to Windows for a run — the real executable and arguments, not just the command you typed.',
    steps: [
      'Settings → Behavior → turn on "Developer mode".',
      'Run any snippet, then look right under its output — a new line shows the literal file (e.g. powershell.exe) and argv this app invoked for that run.',
      'Useful for the rare case where a command behaves differently here than when you type it yourself into a terminal — this shows exactly how it was quoted/wrapped for that shell, which is often the actual difference.',
      'Off by default since most runs don\'t need it — it adds a line to every single output panel.',
    ],
  },
  {
    id: 'updates',
    title: 'Checking for updates',
    summary: 'Nothing updates itself in the background — checking, downloading, and installing are three separate, explicit clicks.',
    steps: [
      'Settings → Updates → "Check for updates".',
      'If a newer version is published, download it, then restart to install — this only works in the installed app, not when running from source.',
    ],
  },
  {
    id: 'backup',
    title: 'Export & import your library',
    summary: 'Back up your whole snippet library to a file, or move it to another machine.',
    steps: [
      'Settings → Data → "Export snippets…" saves everything to a JSON file you choose.',
      '"Import snippets…" adds a previously exported file\'s snippets to your existing library with fresh ids — it never overwrites or duplicates anything by accident.',
    ],
  },
];

function HelpSection() {
  return (
    <div className="settings-section">
      <div className="settings-section-title">How each feature works</div>
      <div className="help-topics">
        {HELP_TOPICS.map((t) => (
          <details className="help-topic" key={t.id}>
            <summary>{t.title}</summary>
            <p className="help-topic-summary">{t.summary}</p>
            <ol className="help-topic-steps">
              {t.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </div>
  );
}

// Categorized instead of one long vertical scroll — a sidebar of tabs, one
// scrolling pane on the right per category. "Automation" bundles the two
// sections about running things without a person watching (the HTTP
// trigger server and file-watch triggers) since they're the same mental
// category to a user even though they're two separate components/files.
const SETTINGS_CATEGORIES: { id: SettingsCategory; label: string; icon: typeof Palette }[] = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'behavior', label: 'Behavior', icon: SlidersHorizontal },
  { id: 'automation', label: 'Automation', icon: Webhook },
  { id: 'updates', label: 'Updates', icon: RefreshCw },
  { id: 'libraries', label: 'Libraries', icon: BookMarked },
  { id: 'data', label: 'Data', icon: Database },
  { id: 'help', label: 'Help', icon: HelpCircle },
];

export function SettingsModal() {
  const { open, initialCategory } = useSettingsStore();
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  useEffect(() => {
    if (open) setCategory(initialCategory);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  return (
    <div className={'screen' + (skipAnim ? ' screen-no-anim' : '')}>
      <div className="screen-header">
        <button type="button" className="icon-btn" title="Back" onClick={closeSettings}>
          <ArrowLeft size={16} />
        </button>
        <div className="screen-header-title">
          <h2>Settings</h2>
        </div>
      </div>
      <div className="settings-screen-layout">
        <nav className="settings-nav">
          {SETTINGS_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              className={'settings-nav-item' + (category === c.id ? ' active' : '')}
              aria-current={category === c.id ? 'page' : undefined}
              onClick={() => setCategory(c.id)}
            >
              <c.icon size={15} />
              <span>{c.label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-panel no-scrollbar">
          {category === 'appearance' && <AppearanceSection />}
          {category === 'behavior' && <BehaviorSection />}
          {category === 'automation' && (
            <>
              <TriggersSection />
              <WatchTriggersSection />
            </>
          )}
          {category === 'updates' && <UpdatesSection />}
          {category === 'libraries' && <LibrariesSection />}
          {category === 'data' && (
            <>
              <DataSection />
              <p className="field-hint" style={{ margin: '4px 0 12px' }}>
                Toggle the launcher anytime from the tray icon, or with the global hotkey (Behavior).
              </p>
            </>
          )}
          {category === 'help' && <HelpSection />}
        </div>
      </div>
    </div>
  );
}
