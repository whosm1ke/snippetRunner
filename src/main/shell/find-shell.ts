// shell/find-shell.ts — which program to start for each shell, in order of
// preference. Most are just looked up on PATH; Git Bash needs more care.
import fs from 'node:fs';
import path from 'node:path';
import type { ShellType } from '@shared/types';

export const SHELL_CANDIDATES: Record<ShellType, string[]> = {
  powershell: ['powershell.exe'],
  cmd: ['cmd.exe'],
  gitbash: ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe', 'bash.exe'],
  wsl: ['wsl.exe'],
  node: ['node.exe', 'node'],
  python: ['python.exe', 'py.exe', 'python'],
  // Windows 10 1809+ ships OpenSSH's client at this fixed path, but it's
  // also commonly just on PATH — try both.
  ssh: ['ssh.exe', 'C:\\Windows\\System32\\OpenSSH\\ssh.exe'],
};

function onPath(name: string, env: NodeJS.ProcessEnv): string[] {
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path');
  const dirs = (pathKey && env[pathKey] ? env[pathKey]! : '').split(path.delimiter).map((d) => d.replace(/^"|"$/g, '')).filter(Boolean);
  return dirs.map((d) => path.join(d, name)).filter((file) => fs.existsSync(file));
}

/** Windows' own bash.exe (in System32, or the Store alias) starts WSL — a different system with other files and tools, not Git Bash. */
function startsWsl(file: string, env: NodeJS.ProcessEnv): boolean {
  const lower = file.toLowerCase();
  const windowsDir = (env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows').toLowerCase();
  return lower.startsWith(windowsDir) || lower.includes('\\microsoft\\windowsapps\\');
}

/**
 * The list to actually try for `shell`. For Git Bash: next to whichever
 * git.exe is on PATH (Git's installer adds only that by default, wherever it
 * was installed), then the usual folders, then a bash.exe on PATH that isn't
 * WSL's.
 */
export function resolveCandidates(shell: ShellType, candidates: string[], env: NodeJS.ProcessEnv = process.env): string[] {
  if (shell !== 'gitbash') return candidates;
  const besideGit = onPath('git.exe', env).flatMap((git) => [path.join(git, '..', '..', 'bin', 'bash.exe'), path.join(git, '..', '..', '..', 'bin', 'bash.exe')]).filter((file) => fs.existsSync(file));
  const listed = candidates.flatMap((c) => (c.includes('\\') ? [c] : onPath(c, env).filter((file) => !startsWsl(file, env))));
  return [...new Set([...besideGit, ...listed])];
}

/** The first program for `shell` that is really there, for a caller that can't try them one after another; null if none is. */
export function findShell(shell: ShellType, env: NodeJS.ProcessEnv = process.env): string | null {
  return resolveCandidates(shell, SHELL_CANDIDATES[shell], env).find((c) => (path.isAbsolute(c) ? fs.existsSync(c) : onPath(c, env).length > 0)) ?? null;
}
