// DataPage.tsx — Settings → Data: autostart, global variables, export and import.
import { useEffect, useState } from 'react';
import { emitSnippetsChanged } from '../../../lib/events';
import { showToast } from '../../../lib/toast';
import { openVariables } from '../../../store/useVariablesStore';
import { state } from '../../../../modules/state';

export function DataPage() {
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
