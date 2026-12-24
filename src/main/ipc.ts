// ipc.ts — every ipcMain.handle/on registration. Pure wiring: each handler
// delegates to the relevant module (shell/exec, storage/*, hotkey, terminal)
// and shapes its response — no execution or persistence logic lives here.
import { ipcMain, clipboard, dialog, shell, app, type IpcMainInvokeEvent } from 'electron';
import fs from 'node:fs';

import { getMainWindow, hideWindow, showWindow, suppressNextBlurHide } from './window';
import { registerHotkey, getCurrentHotkey } from './hotkey';
import { launchesAtLogin, setLaunchAtLogin } from './loginItem';
import { runShellCommand, startFolder } from './shell/exec';
import { openTerminal } from './shell/terminal';
import * as processManager from './shell/process-manager';
import { readShellHistorySources } from './shell/history-import';
import { refreshComputedVariable } from './computedVariables';
import * as watchTriggersStore from './storage/watchTriggers';
import { syncFileWatchers } from './fileWatcher';
import { envListToObject } from './env-utils';
import { stripBom } from './json-file';
import { hotkeyProblem } from '@shared/hotkey';
import { currentSecrets, logRun } from './run-log';
import { extractCapturesSafely } from './safe-captures';

import * as snippetsStore from './storage/snippets';
import * as historyStore from './storage/history';
import * as appSettingsStore from './storage/app-settings';
import * as variablesStore from './storage/variables';
import * as groupsStore from './storage/groups';
import * as pipelinesStore from './storage/pipelines';
import * as librariesStore from './storage/libraries';
import { importSnippets } from './storage/foreign-snippets';
import { loadForWindow, assertWindowHasList } from './storage/window-copy';
import * as updater from './updater';
import { startTriggerServer, stopTriggerServer, isTriggerServerRunning } from './triggerServer';

import type {
  RunCommandPayload,
  RunSequencePayload,
  SequenceStepResult,
  OpenTerminalPayload,
  StartProcessPayload,
  Capture,
  TriggerConfig,
} from '@shared/types';

export function registerIpcHandlers(): void {
  ipcMain.handle('run-command', async (_event: IpcMainInvokeEvent, payload: RunCommandPayload | string) => {
    const {
      command,
      snippetId = null,
      snippetName = 'Untitled',
      cwd = null,
      shell: shellType = 'powershell',
      elevated = false,
      env = null,
      stdin = null,
      debug = false,
      ssh = null,
    } = (payload && typeof payload === 'object' ? payload : { command: payload }) as RunCommandPayload;

    // An elevated run pops a real UAC consent prompt — a genuinely separate
    // OS window that would otherwise blur (and hide) the launcher the
    // instant it appears, before the user ever gets to answer it.
    if (elevated) suppressNextBlurHide();

    const startedAt = Date.now();
    const secretsBefore = currentSecrets();
    const result = await runShellCommand(command, {
      cwd, shell: shellType, elevated, env: envListToObject(env), stdin, debug, ssh,
    });
    logRun({ snippetId, snippetName, command: String(command ?? ''), exitCode: result.code, startedAt, stdout: result.stdout, stderr: result.stderr, secretsBefore });

    return result;
  });

  ipcMain.handle('run-sequence', async (_event: IpcMainInvokeEvent, payload: RunSequencePayload) => {
    const {
      steps = [],
      snippetId = null,
      snippetName = 'Untitled',
      cwd = null,
      shell: shellType = 'powershell',
      elevated = false,
      env = null,
      stopOnError = false,
      ssh = null,
    } = (payload && typeof payload === 'object' ? payload : {}) as RunSequencePayload;

    const stepList = Array.isArray(steps) ? steps.filter((s) => typeof s === 'string' && s.trim()) : [];
    if (stepList.length === 0) {
      return { steps: [], overallCode: 1 };
    }

    const startedAt = Date.now();
    const secretsBefore = currentSecrets();
    const results: SequenceStepResult[] = [];
    const envObj = envListToObject(env);
    for (const step of stepList) {
      if (elevated) suppressNextBlurHide(); // every step brings its own UAC prompt
      // eslint-disable-next-line no-await-in-loop
      const result = await runShellCommand(step, { cwd, shell: shellType, elevated, env: envObj, ssh });
      results.push({ command: step, ...result });
      if (stopOnError && result.code !== 0) break; // remaining steps are simply absent from `results`
    }
    const overallCode = results.every((r) => r.code === 0) ? 0 : 1;
    logRun({
      snippetId,
      snippetName,
      command: stepList.join('\n'),
      exitCode: overallCode,
      startedAt,
      stdout: results.map((r, i) => `--- step ${i + 1} ---\n${r.stdout}`).join('\n'),
      stderr: results.map((r) => r.stderr).filter(Boolean).join('\n'),
      secretsBefore,
    });

    return { steps: results, overallCode };
  });

  ipcMain.handle('open-terminal', async (_event: IpcMainInvokeEvent, payload: OpenTerminalPayload) => {
    // A real, separate console window is about to steal focus.
    suppressNextBlurHide();
    return openTerminal(payload || {});
  });

  ipcMain.handle('start-process', async (_event: IpcMainInvokeEvent, payload: StartProcessPayload) => {
    const { snippetId, command, cwd = null, shell: shellType = 'powershell', env = null, autoRestart = false, stdin = null, ssh = null } = payload || {};
    return processManager.startProcess({ snippetId, command, cwd, shellType, env: envListToObject(env), autoRestart, stdin, ssh });
  });

  ipcMain.handle('stop-process', async (_event: IpcMainInvokeEvent, snippetId: string) => {
    return processManager.stopProcess(snippetId);
  });

  ipcMain.handle('restart-process', async (_event: IpcMainInvokeEvent, snippetId: string) => {
    return processManager.restartProcess(snippetId);
  });

  ipcMain.handle('list-processes', async () => {
    return processManager.listProcesses();
  });

  ipcMain.handle('copy-text', async (_event: IpcMainInvokeEvent, text: string) => {
    clipboard.writeText(String(text ?? ''));
    return true;
  });

  ipcMain.handle('load-snippets', async () => {
    return loadForWindow('snippets');
  });

  ipcMain.handle('save-snippets', async (_event: IpcMainInvokeEvent, snippets: unknown) => {
    assertWindowHasList('snippets');
    return snippetsStore.saveSnippetsFromWindow(snippets);
  });

  ipcMain.handle('extract-captures', async (_event: IpcMainInvokeEvent, captures: Capture[] | null, text: string) => {
    return extractCapturesSafely(captures, String(text ?? ''));
  });

  ipcMain.handle('get-history', async () => {
    return historyStore.readHistory();
  });

  ipcMain.handle('clear-history', async () => {
    return historyStore.clearHistory();
  });

  ipcMain.handle('export-snippets', async () => {
    suppressNextBlurHide();
    const win = getMainWindow();
    const { canceled, filePath } = await dialog.showSaveDialog(win!, {
      title: 'Export snippets',
      defaultPath: 'snippets-export.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false };
    try {
      fs.writeFileSync(filePath, JSON.stringify(snippetsStore.readSnippets(), null, 2), 'utf8');
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: String((err as Error).message || err) };
    }
  });

  ipcMain.handle('import-snippets', async () => {
    suppressNextBlurHide();
    const win = getMainWindow();
    const { canceled, filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Import snippets',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePaths[0]) return { ok: false };
    try {
      const raw = fs.readFileSync(filePaths[0], 'utf8');
      const parsed = JSON.parse(stripBom(raw));
      if (!Array.isArray(parsed)) return { ok: false, error: 'File must contain an array of snippets.' };
      return { ok: true, ...importSnippets(parsed) };
    } catch (err) {
      return { ok: false, error: String((err as Error).message || err) };
    }
  });

  ipcMain.handle('get-launch-on-startup', async () => {
    return launchesAtLogin();
  });

  ipcMain.handle('set-launch-on-startup', async (_event: IpcMainInvokeEvent, enabled: boolean) => {
    setLaunchAtLogin(Boolean(enabled));
    return launchesAtLogin();
  });

  ipcMain.handle('get-hotkey', async () => {
    const settings = appSettingsStore.readAppSettings();
    return { saved: settings.hotkey, active: getCurrentHotkey() };
  });

  ipcMain.handle('set-hotkey', async (_event: IpcMainInvokeEvent, accelerator: string) => {
    if (typeof accelerator !== 'string' || !accelerator.trim()) {
      return { ok: false, error: 'Empty shortcut.', active: getCurrentHotkey() };
    }
    const problem = hotkeyProblem(accelerator);
    if (problem) return { ok: false, error: problem, active: getCurrentHotkey() };
    const ok = registerHotkey(accelerator);
    if (ok) {
      appSettingsStore.updateAppSettings((settings) => ({ ...settings, hotkey: accelerator }));
      return { ok: true, active: getCurrentHotkey() };
    }
    return {
      ok: false,
      error: 'Could not register that shortcut — it may already be in use by another app.',
      active: getCurrentHotkey(),
    };
  });

  ipcMain.handle('get-variables', async () => {
    return loadForWindow('variables');
  });

  ipcMain.handle('save-variables', async (_event: IpcMainInvokeEvent, vars: unknown) => {
    assertWindowHasList('variables');
    return variablesStore.writeVariables(vars);
  });

  ipcMain.handle('get-groups', async () => {
    return loadForWindow('groups');
  });

  ipcMain.handle('save-groups', async (_event: IpcMainInvokeEvent, groups: unknown) => {
    assertWindowHasList('groups');
    return groupsStore.saveGroupsFromWindow(groups);
  });

  ipcMain.handle('get-pipelines', async () => {
    return loadForWindow('pipelines');
  });

  ipcMain.handle('save-pipelines', async (_event: IpcMainInvokeEvent, pipelines: unknown) => {
    assertWindowHasList('pipelines');
    return pipelinesStore.savePipelinesFromWindow(pipelines);
  });

  // Backs the Health panel's "missing folder" check — a plain
  // fs.existsSync, but the renderer has no fs access of its own (sandboxed,
  // no Node integration), so even this one-line check needs a round trip.
  ipcMain.handle('path-exists', async (_event: IpcMainInvokeEvent, targetPath: string) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
    try {
      return fs.existsSync(targetPath);
    } catch {
      return false;
    }
  });

  ipcMain.handle('refresh-computed-variable', async (_event: IpcMainInvokeEvent, variableId: string) => {
    return refreshComputedVariable(variableId);
  });

  ipcMain.handle('get-watch-triggers', async () => {
    return loadForWindow('file-watch triggers');
  });

  ipcMain.handle('save-watch-triggers', async (_event: IpcMainInvokeEvent, triggers: unknown) => {
    assertWindowHasList('file-watch triggers');
    const saved = watchTriggersStore.writeWatchTriggers(triggers);
    syncFileWatchers();
    return saved;
  });

  ipcMain.handle('pick-watch-path', async (_event: IpcMainInvokeEvent, defaultPath?: string, kind: 'file' | 'folder' = 'folder') => {
    suppressNextBlurHide();
    const win = getMainWindow();
    const { canceled, filePaths } = await dialog.showOpenDialog(win!, {
      title: kind === 'file' ? 'Choose a file to watch' : 'Choose a folder to watch',
      // One or the other: with both, Windows shows a folder dialog in which
      // no file can be picked.
      properties: [kind === 'file' ? 'openFile' : 'openDirectory'],
      // Re-picking an already-set trigger's path opens Explorer already
      // pointed at it (its containing folder for a file, or itself for a
      // directory) instead of always starting from Explorer's own default.
      defaultPath: defaultPath || undefined,
    });
    if (canceled || !filePaths[0]) return { ok: false };
    return { ok: true, path: filePaths[0] };
  });

  ipcMain.handle('get-home-folder', async () => startFolder(null));

  ipcMain.handle('pick-run-folder', async (_event: IpcMainInvokeEvent, now?: string) => {
    suppressNextBlurHide();
    const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow()!, {
      title: 'Choose the folder it runs in',
      properties: ['openDirectory'],
      defaultPath: startFolder(now),
    });
    return canceled || !filePaths[0] ? { ok: false } : { ok: true, path: filePaths[0] };
  });

  ipcMain.handle('get-shell-history', async () => {
    return readShellHistorySources();
  });

  ipcMain.handle('get-libraries', async () => {
    return librariesStore.readLibraries();
  });

  ipcMain.handle('add-library', async (_event: IpcMainInvokeEvent, url: string) => {
    try {
      return { ok: true, ...(await librariesStore.addLibrary(String(url ?? ''))) };
    } catch (err) {
      return { ok: false, error: String((err as Error).message || err) };
    }
  });

  ipcMain.handle('sync-library', async (_event: IpcMainInvokeEvent, libraryId: string) => {
    try {
      return { ok: true, ...(await librariesStore.syncLibrary(libraryId)) };
    } catch (err) {
      return { ok: false, error: String((err as Error).message || err) };
    }
  });

  ipcMain.handle('remove-library', async (_event: IpcMainInvokeEvent, libraryId: string) => {
    return librariesStore.removeLibrary(libraryId);
  });

  ipcMain.handle('open-path', async (_event: IpcMainInvokeEvent, targetPath: string) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) return { ok: false };
    try {
      const result = await shell.openPath(targetPath);
      return result ? { ok: false, error: result } : { ok: true };
    } catch (err) {
      return { ok: false, error: String((err as Error).message || err) };
    }
  });

  ipcMain.handle('get-app-version', async () => {
    return app.getVersion();
  });

  ipcMain.handle('check-for-updates', async () => {
    updater.checkForUpdates();
  });

  ipcMain.handle('download-update', async () => {
    updater.downloadUpdate();
  });

  ipcMain.handle('quit-and-install', async () => {
    updater.quitAndInstall();
  });

  ipcMain.handle('get-trigger-config', async (): Promise<TriggerConfig & { running: boolean }> => {
    const { trigger } = appSettingsStore.readAppSettings();
    return { ...trigger, running: isTriggerServerRunning() };
  });

  ipcMain.handle('set-trigger-config', async (_event: IpcMainInvokeEvent, patch: { enabled?: boolean; port?: number }) => {
    const { trigger } = appSettingsStore.updateAppSettings((settings) => {
      const port = Number.isFinite(patch.port) ? Math.min(65535, Math.max(1024, Math.round(patch.port as number))) : settings.trigger.port;
      return { ...settings, trigger: { ...settings.trigger, port, enabled: Boolean(patch.enabled ?? settings.trigger.enabled) } };
    });
    if (trigger.enabled) await startTriggerServer(trigger.port);
    else stopTriggerServer();
    return { ...trigger, running: isTriggerServerRunning() };
  });

  ipcMain.handle('regenerate-trigger-token', async () => {
    const { trigger } = appSettingsStore.updateAppSettings((settings) => ({
      ...settings,
      trigger: { ...settings.trigger, token: appSettingsStore.newTriggerToken() },
    }));
    // A live server reads the token fresh from disk on every request (see
    // triggerServer.ts's handleRequest), so no restart is needed here.
    return { ...trigger, running: isTriggerServerRunning() };
  });

  ipcMain.on('quit-app', () => {
    app.isQuitting = true;
    app.quit();
  });

  ipcMain.on('hide-window', () => {
    hideWindow();
  });

  ipcMain.on('show-window', () => {
    showWindow();
  });
}
