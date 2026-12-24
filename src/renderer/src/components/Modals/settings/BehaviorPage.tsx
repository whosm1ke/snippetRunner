// BehaviorPage.tsx — Settings → Behavior: the global hotkey and what happens when a command finishes.
import { playTone } from '../../../lib/appearance';
import { useUiStore } from '../../../store/useUiStore';
import { HotkeyField } from '../HotkeyField';

export function BehaviorPage() {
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
