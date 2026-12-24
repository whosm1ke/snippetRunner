// shell/terminal.ts — opens a real, visible, interactive terminal window
// that has already run a command, in the snippet's own shell.
//
// Spawning the target shell directly with detached:true is NOT reliable
// from an Electron main process on Windows: a console-subsystem process
// with no console of its own does not always get a fresh one allocated
// the way it does when typed into an existing shell, so it can exit
// silently with nothing ever appearing on screen.
//
// The robust, standard technique (same one Explorer's "Run" and VS Code's
// "Open in terminal" ultimately rely on) is to go through `cmd.exe /c
// start`, which explicitly asks the shell to create a brand-new console
// window for the child process. The command itself travels in an environment
// variable (see cmd-line.ts): on the command line, cmd would run everything
// after the first `&&` itself, hidden, and refuse more than 8,191 characters.
import { spawn } from 'node:child_process';
import { psQuote } from '../ps-quote';
import { cmdArgs, cmdWithText } from './cmd-line';
import { NO_SSH_HOST, remoteCommand, shellNotFoundMessage, folderProblem, startFolder } from './exec';
import { findShell, SHELL_CANDIDATES } from './find-shell';
import type { ShellType, OkResult, OpenTerminalPayload, SshConfig } from '@shared/types';

/** A PowerShell literal that reaches a program as exactly `arg`: Windows PowerShell passes quotes inside an argument on unescaped. */
function nativeArg(arg: string): string {
  return psQuote(arg.replace(/(\\*)"/g, '$1$1\\"'));
}

/** The arguments that run `command` in a non-PowerShell shell and then leave it open for more. */
function interactiveArgs(shellType: ShellType, command: string, cwd: string | null | undefined, ssh: SshConfig | null | undefined): string[] {
  switch (shellType) {
    case 'gitbash':
      return command ? ['--login', '-i', '-c', `${command}\nexec bash --login -i`] : ['--login', '-i'];
    case 'wsl':
      return command ? ['-e', 'bash', '-lic', `${command}\nexec bash -li`] : [];
    case 'node':
      return command ? ['-i', '-e', command] : ['-i'];
    case 'python':
      return command ? ['-i', '-c', command] : ['-i'];
    default: {
      // ssh. No BatchMode here, unlike a normal run: in a real window the
      // user can type a password or confirm a new host.
      const { port, identityFile, username, host } = ssh!;
      const target = `${username ? `${username}@` : ''}${host}`;
      return ['-t', '-p', String(port), ...(identityFile ? ['-i', identityFile] : []), target, `${remoteCommand(command || ':', cwd)}\nexec "\${SHELL:-sh}" -l`];
    }
  }
}

/** What the new window runs: the command itself for PowerShell and CMD, otherwise the snippet's own shell started from a PowerShell window (which stays open if that shell can't start, showing why). */
function windowFor(shellType: ShellType, command: string, cwd: string | null | undefined, ssh: SshConfig | null | undefined): { args: string[]; env: Record<string, string> } | { error: string } {
  if (shellType === 'cmd') {
    // /k keeps the window open; an empty title ("") is required so `start`
    // doesn't mistake the next token for a window title.
    return cmdWithText(command, (text) => ` start "" cmd.exe${command ? ` /s /k "${text}"` : ' /k'} `);
  }
  let script = command;
  if (shellType !== 'powershell') {
    if (shellType === 'ssh' && !ssh?.host) return { error: NO_SSH_HOST };
    const program = findShell(shellType);
    if (!program) return { error: shellNotFoundMessage(shellType, SHELL_CANDIDATES[shellType]) };
    script = `& ${[program, ...interactiveArgs(shellType, command, cwd, ssh)].map(nativeArg).join(' ')}`;
  }
  if (!script) return { args: cmdArgs(' start "" powershell.exe -NoExit '), env: {} };
  // Encoded only to have no quotes on cmd's line; this part has a fixed length.
  const loader = Buffer.from('$snippet = $env:SNIPPET_RUNNER_SCRIPT; Remove-Item Env:SNIPPET_RUNNER_SCRIPT; Invoke-Expression $snippet', 'utf16le').toString('base64');
  return { args: cmdArgs(` start "" powershell.exe -NoExit -EncodedCommand ${loader} `), env: { SNIPPET_RUNNER_SCRIPT: script } };
}

export function openTerminal({ command = '', cwd = null, shell: shellType = 'powershell', ssh = null }: Omit<OpenTerminalPayload, 'cwd'> & { cwd?: string | null } = {}): Promise<OkResult> {
  const folder = shellType === 'ssh' ? undefined : startFolder(cwd);
  const problem = folder === undefined ? null : folderProblem(folder);
  if (problem) return Promise.resolve({ ok: false, error: problem });
  const window = windowFor(shellType, command, cwd, ssh);
  if ('error' in window) return Promise.resolve({ ok: false, error: window.error });

  return new Promise((resolve) => {
    try {
      const child = spawn('cmd.exe', window.args, {
        cwd: folder,
        env: { ...process.env, ...window.env },
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
        windowsVerbatimArguments: true,
      });
      child.on('spawn', () => resolve({ ok: true }));
      child.on('error', (err) => resolve({ ok: false, error: String((err as Error).message || err) }));
      child.unref();
    } catch (err) {
      resolve({ ok: false, error: String((err as Error).message || err) });
    }
  });
}
