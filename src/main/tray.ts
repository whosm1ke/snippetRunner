// tray.ts — the system tray icon, its context menu, and the one-time
// first-run hint notification pointing new users at the hotkey/tray.
import { Tray, Menu, app, nativeTheme, Notification } from 'electron';
import { hotkeyLabel } from '@shared/hotkey';
import { buildAppIcon } from './icon';
import { toggleFromTray, toggleWindow } from './window';
import { updateAppSettings } from './storage/app-settings';
import type { AppSettings } from '@shared/types';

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

/** Shows a one-time native notification pointing new users at the hotkey/tray, then never again. */
export function maybeShowTrayHint(appSettings: AppSettings, activeHotkey: string | null): void {
  if (appSettings.hasShownTrayHint) return;
  try {
    if (Notification.isSupported()) {
      new Notification({
        title: 'Snippet Runner is running',
        body: activeHotkey ? `Press ${hotkeyLabel(activeHotkey)} to open it from anywhere, or click its icon in the tray.` : 'Click its icon in the tray to open it.',
      }).show();
    }
  } catch (err) {
    console.error('Failed to show tray hint notification:', err);
  }
  updateAppSettings((settings) => ({ ...settings, hasShownTrayHint: true }));
}
