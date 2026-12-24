// HotkeyField.tsx — Settings → Behavior → "Global hotkey": shows the active
// shortcut, records a new one from the keyboard, and registers it on Save.
import { useEffect, useState, type KeyboardEvent } from 'react';
import { errorText } from '../../lib/errors';
import { captureHotkey } from './hotkeyCapture';
import { hotkeyKeys, hotkeyLabel } from '@shared/hotkey';
import { Setting } from './settings/Setting';

const HOW_TO = 'Click it, press the new keys, then Save.';

export function HotkeyField() {
  const [active, setActive] = useState('');
  const [recorded, setRecorded] = useState<string | null>(null); // waiting for Save
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState<{ text: string; problem?: boolean }>({ text: HOW_TO });

  useEffect(() => {
    window.electronAPI.getHotkey().then(
      (hk) => {
        setActive(hk.active || '');
        if (!hk.active) setStatus({ text: `No hotkey is active${hk.saved ? `: ${hotkeyLabel(hk.saved)} is taken by another program` : ''}. Record another one and click Save.`, problem: true });
      },
      (err) => setStatus({ text: errorText(err), problem: true }),
    );
  }, []);

  function startRecording() {
    setRecording(true);
    setRecorded(null);
    setStatus({ text: 'Then click Save. Esc keeps the old ones.' });
  }

  function stopRecording() {
    if (!recording) return;
    setRecording(false); // back to the active shortcut, nothing recorded
    setStatus({ text: HOW_TO });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!recording) return; // Enter and Space press the button
    // Plain Tab still moves on, or the keyboard would be stuck in here.
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return; // still the Enter that started the recording
    if (e.key === 'Escape') {
      stopRecording();
      return;
    }
    const captured = captureHotkey(e);
    if (captured.kind === 'waiting') return;
    if (captured.kind === 'refused') {
      setStatus({ text: captured.reason, problem: true });
      return;
    }
    setRecorded(captured.accelerator);
    setRecording(false);
    setStatus({ text: 'Not saved yet: click Save to use these keys.' });
  }

  async function save() {
    if (!recorded) {
      setStatus({ text: 'Click the field and press the new keys first.', problem: true });
      return;
    }
    const res = await window.electronAPI.setHotkey(recorded);
    setActive(res.active || '');
    setRecorded(null);
    if (res.ok) setStatus({ text: `Saved. ${hotkeyLabel(res.active || recorded)} now shows and hides the window.` });
    else setStatus({ text: `${hotkeyLabel(recorded)}: ${res.error || 'these keys could not be saved.'}`, problem: true });
  }

  const keys = hotkeyKeys(recorded ?? active);
  return (
    <Setting name="Global hotkey" note="Shows and hides the window">
      <button
        type="button"
        id="hotkeyInput"
        className="field-input hotkey"
        data-state={recording || recorded ? 'open' : undefined}
        aria-label={recording ? 'Global hotkey: press the new keys' : `Global hotkey: ${keys.join('+') || 'none'}`}
        aria-describedby="hotkeyStatus"
        onClick={startRecording}
        onKeyDown={onKeyDown}
        onBlur={stopRecording}
      >
        {recording ? 'Press the new keys…' : keys.length > 0 ? keys.map((key) => <kbd key={key}>{key}</kbd>) : 'None'}
      </button>
      <button type="button" className="btn btn-primary" onClick={() => void save()}>Save</button>
      <p className={status.problem ? 'field-hint hotkey-status problem' : 'field-hint hotkey-status'} id="hotkeyStatus" role="status">{status.text}</p>
    </Setting>
  );
}
