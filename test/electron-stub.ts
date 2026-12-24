// test/electron-stub.ts — minimal stand-in for the 'electron' module,
// wired in via vitest.config.ts's resolve.alias. Lets main-process
// pure-logic unit tests (sanitizers, buildInvocation, the cron matcher)
// import their real source files under Vitest — plain Node, no running
// Electron instance — without hand-mocking every transitive import.
// Deliberately minimal: only what's touched at module-load time (e.g.
// paths.ts's top-level `app.getPath('userData')` call) or by the pure
// functions actually under test needs real behavior; everything else is a
// no-op stub.
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

// One private folder per test file (Vitest loads this module afresh for each
// of them), so storage tests running in parallel never share a data file.
export const testDataDir = path.join(os.tmpdir(), 'snippet-runner-vitest', crypto.randomUUID());

export const app = {
  getPath: (name: string) => path.join(testDataDir, name),
  getName: () => 'snippet-runner-vitest',
  getVersion: () => '0.0.0-test',
  isPackaged: false,
  isQuitting: false,
  getLoginItemSettings: () => ({ openAtLogin: false }),
  setLoginItemSettings: () => {},
  whenReady: () => Promise.resolve(),
  on: () => {},
  quit: () => {},
};

/** Every notification the code under test has shown, newest last. */
export const shownNotifications: { title?: string; body?: string }[] = [];

export class Notification {
  static isSupported() {
    return true;
  }
  constructor(opts: { title?: string; body?: string }) {
    shownNotifications.push(opts);
  }
  show() {}
  on() {}
}

export const nativeTheme = { shouldUseDarkColorsForSystemIntegratedUI: false, on: () => {} };

export const nativeImage = {
  createFromBuffer: () => ({}),
  createEmpty: () => ({}),
};

export const ipcMain = { handle: () => {}, on: () => {} };
export const ipcRenderer = { invoke: () => Promise.resolve(), send: () => {}, on: () => {}, removeListener: () => {} };
export const clipboard = { writeText: () => {} };
export const dialog = {
  showSaveDialog: async () => ({ canceled: true, filePath: undefined }),
  showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
};
export const shell = { openPath: async () => '' };
export const globalShortcut = { register: () => true, unregister: () => {}, unregisterAll: () => {} };
export const screen = { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) };

export class BrowserWindow {
  static getAllWindows() {
    return [];
  }
  webContents = { on: () => {}, send: () => {}, isDevToolsFocused: () => false };
  constructor(_opts?: unknown) {}
  loadFile() {}
  loadURL() {}
  setAlwaysOnTop() {}
  setVisibleOnAllWorkspaces() {}
  on() {}
  show() {}
  hide() {}
  focus() {}
  isVisible() {
    return false;
  }
  isDestroyed() {
    return false;
  }
  setPosition() {}
}

export class Tray {
  constructor(_icon?: unknown) {}
  setToolTip() {}
  setContextMenu() {}
  on() {}
}

// Reversible and visibly not plaintext, with the same per-value overhead a
// real AES-GCM blob has (prefix + nonce + tag), so length caps are realistic.
const CIPHER_OVERHEAD = Buffer.alloc(31, 0x2e);
export const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (text: string) => Buffer.concat([CIPHER_OVERHEAD, Buffer.from(text, 'utf8').map((b) => b ^ 0x5a)]),
  decryptString: (blob: Buffer) => {
    if (!blob.subarray(0, 31).equals(CIPHER_OVERHEAD)) throw new Error('Error while decrypting the ciphertext');
    return Buffer.from(blob.subarray(31).map((b) => b ^ 0x5a)).toString('utf8');
  },
};

export const Menu = { buildFromTemplate: () => ({}) };
export const contextBridge = { exposeInMainWorld: () => {} };
