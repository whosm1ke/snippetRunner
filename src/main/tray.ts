// tray.ts — the system tray icon, its context menu, and the notification
// that says once where the window went.
import { Tray, Menu, app, nativeTheme, Notification } from 'electron';
import { hotkeyLabel } from '@shared/hotkey';
import { buildAppIcon } from './icon';
import { showWindow, toggleFromTray, toggleWindow } from './window';
import { readAppSettings, updateAppSettings } from './storage/app-settings';

let tray: Tray | null = null;
let hotkey: string | null = null;

/** The menu and the tooltip both name the shortcut that works right now. */
function describeHotkey(): void {
  if (!tray) return;
  tray.setToolTip(hotkey ? `Snippet Runner (${hotkeyLabel(hotkey)})` : 'Snippet Runner');
  tray.setContextMenu(Menu.buildFromTemplate([
    // Only shown in the menu: hotkey.ts is what registers it.
    { label: 'Show or hide', click: toggleWindow, ...(hotkey ? { accelerator: hotkey, registerAccelerator: false } : {}) },
    { type: 'separator' },
    {
      label: 'Quit Snippet Runner',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]));
}

export function createTray(): Tray {
  tray = new Tray(buildAppIcon());
  describeHotkey();
  tray.on('click', toggleFromTray);
  // The taskbar turned light or dark
  nativeTheme.on('updated', () => tray?.setImage(buildAppIcon()));
  return tray;
}

/** Called by hotkey.ts whenever the active accelerator changes. */
export function setTrayHotkey(accelerator: string | null): void {
  hotkey = accelerator;
  describeHotkey();
}

let hint: Notification | null = null; // kept, or it is collected and a click on it does nothing

/** Once ever, the first time the window disappears: the app is still there, and this is how to get back to it. */
export function maybeShowTrayHint(): void {
  if (readAppSettings().hasShownTrayHint) return;
  updateAppSettings((settings) => ({ ...settings, hasShownTrayHint: true }));
  if (!Notification.isSupported()) return;
  hint = new Notification({
    title: 'Snippet Runner is still running',
    body: hotkey ? `Press ${hotkeyLabel(hotkey)} to bring it back, or click its icon next to the clock.` : 'Click its icon next to the clock to bring it back.',
  });
  hint.on('click', showWindow);
  hint.show();
}
