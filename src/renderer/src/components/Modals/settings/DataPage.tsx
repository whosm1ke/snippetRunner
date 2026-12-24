// DataPage.tsx — Settings → Data: autostart, global variables, export and import.
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { emitSnippetsChanged } from '../../../lib/events';
import { showToast } from '../../../lib/toast';
import { openVariables } from '../../../store/useVariablesStore';
import { state } from '../../../../modules/state';
import { Setting, Toggle } from './Setting';

async function exportSnippets(): Promise<void> {
  const res = await window.electronAPI.exportSnippets();
  if (res.ok) showToast(`Exported to ${res.filePath}`, 'success');
  else if (res.error) showToast(`Not exported: ${res.error}`, 'error');
}

async function importSnippets(): Promise<void> {
  const res = await window.electronAPI.importSnippets();
  if (res.ok) {
    state.snippets = res.snippets;
    emitSnippetsChanged();
    showToast(`Imported ${res.importedCount} snippet${res.importedCount === 1 ? '' : 's'}`, 'success');
  } else if (res.error) {
    showToast(`Not imported: ${res.error}`, 'error');
  }
}

export function DataPage() {
  const [autostart, setAutostart] = useState(false);
  useEffect(() => { void window.electronAPI.getLaunchOnStartup().then(setAutostart); }, []);

  async function changeAutostart(on: boolean) {
    setAutostart(on); // Windows has the last word, a moment later
    const enabled = await window.electronAPI.setLaunchOnStartup(on);
    setAutostart(enabled);
    showToast(enabled ? 'Snippet Runner will start with Windows' : 'Snippet Runner will not start with Windows any more');
  }

  return (
    <>
      <Toggle id="launchOnStartupToggle" checked={autostart} onChange={(on) => void changeAutostart(on)} note="hidden in the tray">Start with Windows</Toggle>
      <hr />
      <Setting name="Variables" note="Values reused in {{placeholders}}">
        <button type="button" className="btn btn-outline" onClick={openVariables}>Manage variables…</button>
      </Setting>
      <Setting name="Snippets in a file" note="Import adds, it never replaces">
        <button type="button" id="exportBtn" className="btn btn-outline" onClick={() => void exportSnippets()}><ArrowUp /><span>Export…</span></button>
        <button type="button" id="importBtn" className="btn btn-outline" onClick={() => void importSnippets()}><ArrowDown /><span>Import…</span></button>
      </Setting>
    </>
  );
}
