// BehaviorPage.tsx — Settings → Behavior: the global hotkey, what happens when
// a command finishes, and ending the app.
import { Power } from 'lucide-react';
import { playTone } from '../../../lib/appearance';
import { useUiStore } from '../../../store/useUiStore';
import { HotkeyField } from '../HotkeyField';
import { Toggle } from './Setting';

export function BehaviorPage() {
  const ui = useUiStore();
  return (
    <>
      <HotkeyField />
      <hr />
      <Toggle id="soundToggle" checked={ui.soundEnabled} onChange={(on) => { ui.setSoundEnabled(on); if (on) playTone(true); }}>
        Play a sound when a command finishes
      </Toggle>
      <Toggle
        id="notificationsToggle"
        checked={ui.notificationsEnabled}
        onChange={(on) => {
          ui.setNotificationsEnabled(on);
          if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
        }}
        note="if the window is hidden. Automatic runs always show one."
      >
        Show a Windows notification when a command you started finishes
      </Toggle>
      <Toggle id="devModeToggle" checked={ui.devModeEnabled} onChange={ui.setDevModeEnabled} note="show the exact call under each output">
        Developer mode
      </Toggle>
      <hr />
      <div className="settings-line">
        <button type="button" className="btn btn-outline" onClick={() => window.electronAPI.quitApp()}><Power /><span>Quit Snippet Runner</span></button>
        <span className="field-hint">Schedules and the hotkey stop until you start it again</span>
      </div>
    </>
  );
}
