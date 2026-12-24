// BehaviorPage.tsx — Settings → Behavior: the global hotkey and what happens
// when a command finishes.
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
        note="if the window is hidden"
      >
        Show a Windows notification when a command finishes
      </Toggle>
      <Toggle id="devModeToggle" checked={ui.devModeEnabled} onChange={ui.setDevModeEnabled} note="show the exact call under each output">
        Developer mode
      </Toggle>
    </>
  );
}
