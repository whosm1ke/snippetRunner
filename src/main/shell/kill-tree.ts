// shell/kill-tree.ts — ends a process together with everything it started.
// A plain `child.kill()` only signals the direct child — on Windows that's
// very often a shell (cmd.exe/powershell.exe) with the actual work (node,
// docker, npm…) running as *its* child, which would be orphaned and keep
// running invisibly. `taskkill /T` walks and kills the whole tree.
import { execFile } from 'node:child_process';

/** Resolves once taskkill is done, whether or not there was anything left to kill. */
export function killTree(pid: number): Promise<void> {
  return new Promise((resolve) => {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve());
  });
}
