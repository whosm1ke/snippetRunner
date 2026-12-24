// window.ts — the single launcher BrowserWindow: creation, show/hide/toggle,
// and (since the window became user-resizable) persisting/restoring its size.
import path from 'node:path';
import { app, BrowserWindow, screen, type NativeImage } from 'electron';
import { readAppSettings, updateAppSettings } from './storage/app-settings';
import { setWindowSender } from './window-push';
import { initialSize, isRealResize, launcherBounds, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH, type Size } from './window-bounds';

let mainWindow: BrowserWindow | null = null;
let saveSizeTimer: ReturnType<typeof setTimeout> | null = null;

// A handful of actions this app itself triggers deliberately spawn (or
// bring forward) another OS-level window that steals focus — a real
// terminal (shell/terminal.ts's openTerminal), a UAC elevation prompt
// (shell/exec.ts's elevated path), a native file/folder picker
// (dialog.showOpenDialog/showSaveDialog in ipc.ts). Every one of those used
// to blur this window instantly, which the 'blur' handler below then read
// as "the user clicked away" and hid the launcher — vanishing it out from
// under whatever action the user had just clicked *inside* it to start.
// ipc.ts calls suppressNextBlurHide() right before any of those, so a blur
// landing inside the grace window is treated as "caused by us", not by the
// user actually clicking elsewhere.
let suppressBlurHideUntil = 0;
export function suppressNextBlurHide(ms = 2000): void {
  suppressBlurHideUntil = Date.now() + ms;
}

let hiddenByBlurAt = 0;

// The size the user chose. Kept here rather than asked from the window: at a
// display scale like 130% the window reports a size rounded to physical
// pixels, and setting that again rounds it again — it used to grow by 2px on
// every show, and the bigger size was saved.
let chosenSize: Size = initialSize(null);
// What the window was last asked to be: the chosen size, fitted to a display.
let askedSize: Size = chosenSize;
let placing = false;

/** Centers the launcher, at its chosen size, on the primary display. */
function placeWindow(win: BrowserWindow): void {
  const { workArea } = screen.getPrimaryDisplay();
  const bounds = launcherBounds(chosenSize, workArea);
  askedSize = { width: bounds.width, height: bounds.height };
  placing = true;
  win.setBounds(bounds);
  // Moving to a display with another scale can resize the window once more.
  const [width, height] = win.getSize();
  if (isRealResize({ width, height }, askedSize)) win.setBounds(bounds);
  placing = false;
}

function saveChosenSize(): void {
  saveSizeTimer = null;
  updateAppSettings((settings) => ({ ...settings, windowSize: chosenSize }));
}

// 'resize' fires continuously while the user drags an edge — debounced so a
// drag doesn't hammer disk I/O, with a short enough delay that a quit or
// crash shortly after resizing is very unlikely to lose it (and the 'close'
// handler below flushes immediately as a belt-and-suspenders backstop). It
// also fires for our own setBounds(), which is not the user's choice.
function onResize(win: BrowserWindow): void {
  if (placing || !win.isVisible()) return;
  const [width, height] = win.getSize();
  if (!isRealResize({ width, height }, askedSize)) return;
  chosenSize = askedSize = { width, height };
  if (saveSizeTimer) clearTimeout(saveSizeTimer);
  saveSizeTimer = setTimeout(saveChosenSize, 400);
}

// electron-vite sets ELECTRON_RENDERER_URL only while `electron-vite dev` is
// running its Vite dev server for the renderer (localhost, HMR); the built
// app never has this env var, so it always falls through to loadFile against
// the packed out/renderer/index.html. Keeping loadFile as the production
// path (not loadURL against a bundled file:// URL) matches how this window
// has always been loaded — only the dev-time source changes.
function loadRendererContent(win: BrowserWindow): void {
  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }
}

export function createWindow(appIcon: NativeImage): BrowserWindow {
  chosenSize = askedSize = initialSize(readAppSettings().windowSize);

  mainWindow = new BrowserWindow({
    ...chosenSize,
    frame: false,
    show: false,
    resizable: true,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    transparent: true,
    backgroundColor: '#00000000',
    // hasShadow + the default WS_THICKFRAME style are what paint the black
    // rectangular artifact behind a rounded, transparent frameless window on
    // Windows — the native shadow/frame don't composite the alpha channel
    // correctly. We draw our own soft shadow in CSS (box-shadow on
    // .app-shell) instead, so both are turned off here. thickFrame:false
    // does *not* disable edge-drag resizing — Chromium's own frameless
    // resize handling (hit-testing near the window edges) is independent of
    // the native thick-frame style, so `resizable: true` above is still
    // enough for a user to drag this window's borders despite frame:false.
    hasShadow: false,
    thickFrame: false,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  setWindowSender((channel, payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
  });

  loadRendererContent(mainWindow);
  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // Before listening for resizes: the window comes out of the constructor a
  // few pixels off, too.
  placeWindow(mainWindow);
  mainWindow.on('resize', () => {
    if (mainWindow) onResize(mainWindow);
  });

  // The renderer crashing (not just a JS error inside it — the whole
  // WebContents process dying, e.g. an out-of-memory kill) would otherwise
  // leave a permanently blank, dead launcher window with no obvious way to
  // recover short of quitting the whole app from the tray. Reload it
  // automatically instead — a fresh load re-reads snippets.json from disk,
  // so nothing unsaved survives anyway.
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('Renderer process gone:', details.reason);
    if (details.reason !== 'clean-exit' && mainWindow) {
      loadRendererContent(mainWindow);
    }
  });

  // Hide (not quit) when the window loses focus — classic launcher behavior.
  // Skipped for a short grace window right after this app itself opened a
  // terminal/UAC prompt/native dialog — see suppressNextBlurHide() above.
  mainWindow.on('blur', () => {
    if (Date.now() < suppressBlurHideUntil) return;
    if (mainWindow && !mainWindow.webContents.isDevToolsFocused()) {
      if (mainWindow.isVisible()) hiddenByBlurAt = Date.now();
      hideWindow();
    }
  });

  mainWindow.on('close', (event) => {
    // Flush immediately rather than relying on the debounced save above —
    // this is the one moment a pending timer could otherwise be cut off
    // (a resize followed right away by Quit from the tray).
    if (saveSizeTimer) {
      clearTimeout(saveSizeTimer);
      saveChosenSize();
    }
    if (!app.isQuitting) {
      event.preventDefault();
      hideWindow();
    }
  });

  return mainWindow;
}

export function showWindow(): void {
  if (!mainWindow) return;
  placeWindow(mainWindow);
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('window-shown');
}

/** For the start of the app: before the page is drawn there is only an empty frame to show. */
export function showWindowWhenReady(): void {
  mainWindow?.once('ready-to-show', showWindow);
}

let whenHidden: (() => void) | null = null;
export function onWindowHidden(callback: () => void): void {
  whenHidden = callback;
}

export function hideWindow(): void {
  if (!mainWindow?.isVisible()) return;
  mainWindow.hide();
  whenHidden?.();
}

export function toggleWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) hideWindow();
  else showWindow();
}

/** For the tray icon: clicking it takes the focus first, so by the time the click arrives an open window is already hidden — and a plain toggle would bring it straight back. */
export function toggleFromTray(): void {
  if (Date.now() - hiddenByBlurAt < 400) return;
  toggleWindow();
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
