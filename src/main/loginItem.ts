// loginItem.ts — starting together with Windows. Windows starts the app with
// HIDDEN_FLAG, and only that start stays in the background: someone who
// opened the app themselves is waiting for its window.
import { app } from 'electron';

export const HIDDEN_FLAG = '--hidden';

const byWindows = { args: [HIDDEN_FLAG] };

export function launchesAtLogin(): boolean {
  // Up to 1.1.0 the entry had no flag, and one switched off in Task Manager is left as it was.
  return app.getLoginItemSettings(byWindows).openAtLogin || app.getLoginItemSettings().openAtLogin;
}

export function setLaunchAtLogin(enabled: boolean): void {
  app.setLoginItemSettings({ openAtLogin: enabled, ...byWindows });
}

/**
 * Whether this start should stay in the background. An entry without the
 * flag can't tell the two kinds of start apart: it gets the flag now, and
 * this one start is taken for Windows' own, as every start used to be.
 */
export function startedByWindows(argv: string[]): boolean {
  if (argv.includes(HIDDEN_FLAG)) return true;
  const old = app.getLoginItemSettings();
  if (!old.openAtLogin || !old.executableWillLaunchAtLogin) return false;
  setLaunchAtLogin(true);
  return true;
}
