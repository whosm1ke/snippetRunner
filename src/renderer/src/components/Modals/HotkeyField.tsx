// HotkeyField.tsx — Settings → Behavior → "Global hotkey": shows the active
// shortcut, records a new one from the keyboard, and registers it on Save.
import { useEffect, useState, type KeyboardEvent } from 'react';
import { captureHotkey, hotkeyLabel } from './hotkeyCapture';

export function HotkeyField() {
  const [active, setActive] = useState('');
  const [recorded, setRecorded] = useState<string | null>(null); // waiting for Save
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void window.electronAPI.getHotkey().then((hk) => {
      setActive(hk.active || '');
      if (!hk.active) setStatus(`No hotkey is active${hk.saved ? `: ${hotkeyLabel(hk.saved)} is taken by another program` : ''}. Record another one and click Save.`);
    });
  }, []);

  function startRecording() {
    setRecording(true);
    setRecorded(null);
    setStatus('');
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!recording) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      startRecording();
      return;
    }
    // Plain Tab still moves on, or the keyboard would be stuck in here.
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      setRecording(false); // back to the active shortcut, nothing recorded
      return;
    }
    const captured = captureHotkey(e);
    if (captured.kind === 'waiting') return;
    if (captured.kind === 'refused') {
      setStatus(captured.reason);
      return;
    }
    setRecorded(captured.accelerator);
    setRecording(false);
    setStatus('Click Save to use this shortcut.');
  }

  async function save() {
    if (!recorded) {
      setStatus('Click the field and press a shortcut first.');
      return;
    }
    const res = await window.electronAPI.setHotkey(recorded);
    setActive(res.active || '');
    setRecorded(null);
    setStatus(res.ok ? `Saved — ${hotkeyLabel(res.active || recorded)} now toggles the launcher.` : `${hotkeyLabel(recorded)}: ${res.error || 'could not save that shortcut.'}`);
  }

  return (
    <>
      <label className="field-label" htmlFor="hotkeyInput">Global hotkey</label>
      <div className="hotkey-row">
        <input
          type="text"
          id="hotkeyInput"
          className={'field-input hotkey-input' + (recording ? ' capturing' : '')}
          readOnly
          placeholder="Click, then press a shortcut…"
          aria-describedby="hotkeyStatus"
          value={recording ? 'Press a shortcut…' : hotkeyLabel(recorded ?? active)}
          onClick={startRecording}
          onKeyDown={onKeyDown}
          onBlur={() => setRecording(false)}
        />
        <button type="button" className="btn btn-small" onClick={save}>
          Save
        </button>
      </div>
      <p className="field-hint" id="hotkeyStatus" role="status">{status}</p>
    </>
  );
}
