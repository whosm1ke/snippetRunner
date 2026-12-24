// shell/exec.ts — the multi-shell command execution engine: how each shell
// is invoked, and running one command under it. Built on execFile with
// explicit argv arrays per shell — not exec()'s shell-string convenience,
// which on Windows always wraps the command as `<shell> /d /s /c "<command>"`
// regardless of which binary you name; that would silently misinterpret the
// command for bash.exe/wsl.exe/node/python. The process itself (limits,
// output, killing) is run-process.ts's concern. There is no "is this command
// dangerous" check anywhere in this file, or anywhere in the app — running a
// command is entirely the caller's responsibility.
import fs from 'node:fs';
import os from 'node:os';
import { layerEnv } from '../env-utils';
import { cmdWithText } from './cmd-line';
import { runElevated } from './elevated';
import { resolveCandidates, SHELL_CANDIDATES } from './find-shell';
import { PS_UTF8_PREAMBLE, withRealExitCode } from './powershell';
import { runProcess } from './run-process';
import type { ShellType, RunResult, SshConfig } from '@shared/types';

export { SHELL_CANDIDATES };

export interface Invocation {
  candidates: string[];
  args: string[];
  /** Variables this shell needs on top of the snippet's own. */
  env?: Record<string, string>;
  /** See ProcessOptions.verbatim. */
  verbatim?: boolean;
}

/** `command` as sent over SSH: `cwd` is a folder on the remote host, so going there is part of the command. */
export function remoteCommand(command: string, cwd: string | null | undefined): string {
  return cwd ? `cd '${cwd.replace(/'/g, `'\\''`)}' && ${command}` : command;
}

/** Builds how to start a non-elevated `command` under `shellType`. `ssh` is only consulted for shellType 'ssh' and `cwd` (normally passed as the process' own `cwd` option) is folded into the remote command text instead, since a local `cwd` has no meaning for a process that isn't actually started on this machine. */
export function buildInvocation(command: string, shellType: ShellType, ssh: SshConfig | null = null, cwd: string | null = null): Invocation {
  switch (shellType) {
    case 'cmd':
      return { candidates: SHELL_CANDIDATES.cmd, verbatim: true, ...cmdWithText(command, (text) => `chcp 65001 > nul & cmd.exe /d /s /c "${text}"`) };
    case 'gitbash':
      return { candidates: SHELL_CANDIDATES.gitbash, args: ['-lc', command] };
    case 'wsl':
      // Without WSL_UTF8, wsl.exe writes its own messages ("There is no
      // distribution…") in UTF-16, which reads as text full of NULs.
      return { candidates: SHELL_CANDIDATES.wsl, args: ['-e', 'bash', '-lc', command], env: { WSL_UTF8: '1' } };
    case 'node':
      return { candidates: SHELL_CANDIDATES.node, args: ['-e', command] };
    case 'python':
      return { candidates: SHELL_CANDIDATES.python, args: ['-c', command], env: { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } };
    case 'ssh': {
      if (!ssh || !ssh.host) return { candidates: [], args: [] }; // callers check for this first
      const args = [
        '-o', 'BatchMode=yes', // never blocks on an interactive password/host-key prompt — fail fast instead of hanging a run forever
        '-o', 'StrictHostKeyChecking=accept-new',
        '-p', String(ssh.port),
        ...(ssh.identityFile ? ['-i', ssh.identityFile] : []),
        `${ssh.username ? `${ssh.username}@` : ''}${ssh.host}`,
        remoteCommand(command, cwd),
      ];
      return { candidates: SHELL_CANDIDATES.ssh, args };
    }
    default:
      return { candidates: SHELL_CANDIDATES.powershell, args: ['-NoProfile', '-NonInteractive', '-Command', PS_UTF8_PREAMBLE + command] };
  }
}

export const NO_SSH_HOST = 'This snippet has no SSH host configured.';

export function shellNotFoundMessage(shellType: ShellType, candidates: string[]): string {
  return `Could not find a "${shellType}" executable. Tried: ${candidates.join(', ')}`;
}

/** The folder a snippet runs in. Without one of its own that is the user's home folder, like in a new terminal — not wherever the app was started from, which is its own folder under Program Files. */
export function startFolder(cwd: string | null | undefined): string {
  return cwd || os.homedir();
}

/** Why a process can't be started in `cwd`, or null if it can. Windows reports a missing folder as "file not found" for the program itself, which sends people looking for a missing PowerShell. */
export function folderProblem(cwd: string): string | null {
  try {
    return fs.statSync(cwd).isDirectory() ? null : `The folder it runs in is a file: ${cwd}. Change it in the snippet's editor.`;
  } catch {
    return `The folder it runs in doesn't exist: ${cwd}. Change it in the snippet's editor, or create the folder.`;
  }
}

export interface RunShellCommandOptions {
  cwd?: string | null;
  shell?: ShellType;
  elevated?: boolean;
  env?: Record<string, string> | null;
  stdin?: string | null;
  debug?: boolean;
  ssh?: SshConfig | null;
  timeLimitMs?: number;
}

/**
 * Runs a command string under one of several shells and returns
 * { stdout, stderr, code, debugInfo? }. Forces UTF-8 in/out so pipes,
 * aliases, and Cyrillic text render correctly.
 */
export async function runShellCommand(command: string, options: RunShellCommandOptions = {}): Promise<RunResult> {
  const { cwd, shell: shellType = 'powershell', elevated = false, env = null, stdin = null, debug = false, ssh = null, timeLimitMs } = options;
  const failed = (stderr: string, code = 1): RunResult => ({ stdout: '', stderr, code });

  if (typeof command !== 'string' || command.trim().length === 0) return failed('Empty command.');
  if (shellType === 'ssh' && (!ssh || !ssh.host)) return failed(NO_SSH_HOST);
  const folder = shellType === 'ssh' ? undefined : startFolder(cwd); // for ssh, `cwd` is part of the remote command
  const problem = folder === undefined ? null : folderProblem(folder);
  if (problem) return failed(problem);

  if (elevated) {
    // Run as Administrator is only wired up for PowerShell today — the
    // elevation wrapper starts an elevated *PowerShell*, so silently running
    // it for another shell's syntax would misinterpret the command. Fail
    // clearly instead of guessing.
    if (shellType !== 'powershell') return failed('Run as Administrator is currently only supported for PowerShell commands.');
    const result = await runElevated({ command, cwd: folder, env, stdin }, { env: { ...process.env }, timeLimitMs });
    result.folder = folder;
    if (debug) result.debugInfo = { file: 'powershell.exe (elevated wrapper)', args: ['-Command', '<elevation script>'] };
    return result;
  }

  const invocation = buildInvocation(shellType === 'powershell' ? withRealExitCode(command) : command, shellType, ssh, cwd || null);
  const processOptions = {
    cwd: folder,
    env: layerEnv({ ...process.env, ...invocation.env }, env),
    stdin,
    verbatim: invocation.verbatim,
    timeLimitMs,
  };
  for (const file of resolveCandidates(shellType, invocation.candidates)) {
    // eslint-disable-next-line no-await-in-loop
    const { notFound, ...result } = await runProcess(file, invocation.args, processOptions);
    if (notFound) continue;
    return { ...result, folder, ...(debug && { debugInfo: { file, args: invocation.verbatim ? ['/c', command] : invocation.args } }) };
  }
  return failed(shellNotFoundMessage(shellType, invocation.candidates), 127);
}
