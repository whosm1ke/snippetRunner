// index.ts — main-process entry point. Pure orchestration: wires the
// window, tray, hotkey, IPC handlers, and scheduler together at startup.
// All the actual logic lives in the modules it requires.
import { app, BrowserWindow, globalShortcut } from 'electron';

import { buildAppIcon } from './icon';
import { createWindow, showWindow, WINDOW_WIDTH, WINDOW_HEIGHT } from './window';
import { createTray, maybeShowTrayHint } from './tray';
import { registerHotkey } from './hotkey';
import { registerIpcHandlers } from './ipc';
import { startScheduler } from './scheduler';
import { initTriggerServer, stopTriggerServer } from './triggerServer';
import { startComputedVariablesTicker } from './computedVariables';
import { initFileWatchers, stopAllFileWatchers } from './fileWatcher';
import { initUpdater } from './updater';
import * as processManager from './shell/process-manager';
import { stopAllRuns } from './shell/run-process';
import { ensureSnippetsFile } from './storage/snippets';
import { ensureHistoryFile } from './storage/history';
import { readAppSettings } from './storage/app-settings';

// Silence the "unused" hint some editors show for size constants imported
// only for their side-effect of documenting window dimensions elsewhere.
void WINDOW_WIDTH;
void WINDOW_HEIGHT;

// Safety nets: this app spends most of its life in the background (tray +
// hotkey, no visible window), so an uncaught exception or an unawaited
// rejected promise would otherwise crash it — or just silently wedge a
// background timer/IPC handler — with no trace of what happened anywhere
// the user would see. Logging here doesn't fix the bug, but it's the
// difference between "the hotkey mysteriously stopped working" and an
// actual error message to go find and diagnose.
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception in main process:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection in main process:', reason);
});

const HOTKEYS = ['Control+Shift+Space', 'Alt+Space'];

// Only one copy may run per data folder. Closing the launcher only hides it,
// so starting it again from the Start menu is the natural way to look for it
// — and a second copy would run every schedule and trigger twice and
// overwrite the first one's files. It asks the running copy to show itself
// and leaves before touching anything. Installed and portable builds share
// the data folder, so they share this lock too.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(start);
} else {
  app.exit(0);
}

function start(): void {
  ensureSnippetsFile();
  ensureHistoryFile();
  registerIpcHandlers();

  const appIcon = buildAppIcon();
  createWindow(appIcon);
  createTray(appIcon);

  const appSettings = readAppSettings();
  // Try the user's saved/custom hotkey first, then fall back through the
  // built-in defaults so a combo taken by another app doesn't strand the user.
  const candidates = [appSettings.hotkey, ...HOTKEYS].filter(Boolean);
  let registeredHotkey: string | null = null;
  for (const accelerator of candidates) {
    if (registerHotkey(accelerator)) {
      registeredHotkey = accelerator;
      console.log(`Global hotkey registered: ${accelerator}`);
      break;
    }
  }
  if (!registeredHotkey) {
    console.error('Could not register any global hotkey. Use the tray icon to open the launcher.');
  }

  maybeShowTrayHint(appSettings, registeredHotkey);
  startScheduler();
  startComputedVariablesTicker();
  initFileWatchers();
  initTriggerServer();
  initUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(appIcon);
    else showWindow();
  });
}

app.on('window-all-closed', () => {
  // Keep the app alive in the background (tray + hotkey stay functional),
  // matching typical launcher/tray-app behavior on Windows.
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// Background processes (see shell/process-manager.ts) are meant to survive
// hiding the window — that's the whole point — but must not survive the app
// actually quitting, or a dev server/docker-compose-up would keep running
// invisibly with nothing left to stop it. quitConfirmed guards against the
// event.preventDefault()+app.quit() below re-entering this same handler in
// an infinite loop once cleanup is done and it's time to actually exit.
let quitConfirmed = false;
app.on('before-quit', (event) => {
  app.isQuitting = true;
  if (quitConfirmed) return;
  event.preventDefault();
  stopTriggerServer();
  stopAllFileWatchers();
  // One-shot runs too: nothing would enforce their time limit any more.
  Promise.all([processManager.stopAll(), stopAllRuns()]).finally(() => {
    quitConfirmed = true;
    app.quit();
  });
});
