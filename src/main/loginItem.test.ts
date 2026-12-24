import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from 'electron';
import { HIDDEN_FLAG, launchesAtLogin, setLaunchAtLogin, startedByWindows } from './loginItem';

// What Windows keeps for the app: compared by its arguments, removed by its name.
let entry: { args: string[]; enabled: boolean } | null;

beforeEach(() => {
  entry = null;
  vi.spyOn(app, 'getLoginItemSettings').mockImplementation(((options?: { args?: string[] }) => ({
    openAtLogin: entry !== null && JSON.stringify(entry.args) === JSON.stringify(options?.args ?? []),
    executableWillLaunchAtLogin: entry?.enabled ?? false,
  })) as typeof app.getLoginItemSettings);
  vi.spyOn(app, 'setLoginItemSettings').mockImplementation((settings) => {
    entry = settings.openAtLogin ? { args: settings.args ?? [], enabled: settings.enabled ?? true } : null;
  });
});

describe('starting with Windows', () => {
  it('can be switched on and off', () => {
    expect(launchesAtLogin()).toBe(false);
    setLaunchAtLogin(true);
    expect(entry?.args).toEqual([HIDDEN_FLAG]);
    expect(launchesAtLogin()).toBe(true);
    setLaunchAtLogin(false);
    expect(launchesAtLogin()).toBe(false);
  });

  it('tells a start by Windows from one by hand', () => {
    setLaunchAtLogin(true);
    expect(startedByWindows(['app.exe', HIDDEN_FLAG])).toBe(true);
    expect(startedByWindows(['app.exe'])).toBe(false);
  });

  it('shows the window when the app is not set to start with Windows', () => {
    expect(startedByWindows(['app.exe'])).toBe(false);
    expect(entry).toBeNull();
  });

  it('marks an entry of an older version, and stays hidden that one time', () => {
    entry = { args: [], enabled: true };
    expect(launchesAtLogin()).toBe(true);
    expect(startedByWindows(['app.exe'])).toBe(true);
    expect(entry).toEqual({ args: [HIDDEN_FLAG], enabled: true });
    expect(startedByWindows(['app.exe'])).toBe(false);
  });

  it('does not bring back an old entry that was switched off in Task Manager', () => {
    entry = { args: [], enabled: false };
    expect(startedByWindows(['app.exe'])).toBe(false);
    expect(entry).toEqual({ args: [], enabled: false });
  });
});
