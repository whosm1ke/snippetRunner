// Covers buildInvocation's per-shell argv construction — the highest
// blast-radius code in the app (CLAUDE.md: runShellCommand uses execFile
// with explicit argv arrays specifically to avoid exec()'s shell-string
// convention misinterpreting the command for non-cmd/powershell shells).
// A TS port that silently changed one shell's args would be invisible by
// eyeballing the diff but would break every snippet run under that shell.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import type { ShellType } from '@shared/types';
import { layerEnv } from '../env-utils';
import { joinCmdLines } from './cmd-line';
import { innerScript, outerScript, parseOutput, type ElevatedCommand } from './elevated';
import { buildInvocation, runShellCommand, SHELL_CANDIDATES } from './exec';
import { resolveCandidates } from './find-shell';
import { runProcess } from './run-process';

describe('buildInvocation', () => {
  it('cmd: sets chcp 65001 first, and never puts the command text on the outer command line', () => {
    const { candidates, args, env, verbatim } = buildInvocation('dir "C:\\a b" & echo %OS%', 'cmd');
    expect(candidates).toBe(SHELL_CANDIDATES.cmd);
    expect(args).toEqual(['/d', '/v:on', '/s', '/c', '"chcp 65001 > nul & cmd.exe /d /s /c "!SNIPPET_RUNNER_COMMAND!""']);
    expect(env).toEqual({ SNIPPET_RUNNER_COMMAND: 'dir "C:\\a b" & echo %OS%' });
    expect(verbatim).toBe(true);
  });

  it('gitbash: -lc with the raw command, tries known Git-for-Windows paths', () => {
    const { candidates, args } = buildInvocation('ls -la', 'gitbash');
    expect(candidates).toContain('bash.exe');
    expect(candidates).toContain('C:\\Program Files\\Git\\bin\\bash.exe');
    expect(args).toEqual(['-lc', 'ls -la']);
  });

  it('wsl: -e bash -lc with the raw command', () => {
    const { candidates, args } = buildInvocation('uname -a', 'wsl');
    expect(candidates).toBe(SHELL_CANDIDATES.wsl);
    expect(args).toEqual(['-e', 'bash', '-lc', 'uname -a']);
  });

  it('node: -e with the raw command', () => {
    const { args } = buildInvocation('console.log(1)', 'node');
    expect(args).toEqual(['-e', 'console.log(1)']);
  });

  it('python: -c with the raw command', () => {
    const { args } = buildInvocation('print(1)', 'python');
    expect(args).toEqual(['-c', 'print(1)']);
  });

  it('powershell (default): -NoProfile -NonInteractive -Command with the UTF-8 preamble prepended', () => {
    const { candidates, args } = buildInvocation('Get-Process', 'powershell');
    expect(candidates).toBe(SHELL_CANDIDATES.powershell);
    expect(args[0]).toBe('-NoProfile');
    expect(args[1]).toBe('-NonInteractive');
    expect(args[2]).toBe('-Command');
    // The preamble is load-bearing (CLAUDE.md) — assert it's actually there,
    // not just that *some* string got prepended.
    expect(args[3]).toContain('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8');
    expect(args[3]).toContain('chcp 65001 > $null');
    expect(args[3].endsWith('Get-Process')).toBe(true);
  });
});

describe('joinCmdLines', () => {
  it('leaves a one-line command exactly as it is', () => {
    expect(joinCmdLines('  echo a & echo b ')).toBe('  echo a & echo b ');
  });

  it('runs lines one after another, keeps blocks and ^ continuations, drops comments', () => {
    expect(joinCmdLines('echo one\r\necho two\n\nrem note\n:: note\necho three')).toBe('echo one & echo two & echo three');
    expect(joinCmdLines('if exist x (\n  echo a\n  echo b\n) else (\n  echo c\n)')).toBe('if exist x ( echo a & echo b ) else ( echo c )');
    expect(joinCmdLines('copy a ^\n  b')).toBe('copy a b');
  });
});

describe('resolveCandidates', () => {
  it("never picks Windows' own bash.exe for Git Bash: that one starts WSL", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-shells-'));
    for (const folder of ['Windows/System32', 'Git/cmd', 'Git/bin', 'msys/bin']) fs.mkdirSync(path.join(dir, folder), { recursive: true });
    for (const file of ['Windows/System32/bash.exe', 'Git/cmd/git.exe', 'Git/bin/bash.exe', 'msys/bin/bash.exe']) fs.writeFileSync(path.join(dir, file), '');
    const env = { SystemRoot: path.join(dir, 'Windows'), Path: ['Windows/System32', 'Git/cmd', 'msys/bin'].map((d) => path.join(dir, d)).join(path.delimiter) };
    const found = resolveCandidates('gitbash', ['bash.exe'], env).map((f) => path.relative(dir, f).replaceAll('\\', '/'));
    expect(found).toEqual(['Git/bin/bash.exe', 'msys/bin/bash.exe']);
    fs.rmSync(dir, { recursive: true });
  });
});

describe('layerEnv', () => {
  it('replaces a variable whatever the case of its name', () => {
    expect(layerEnv({ TEMP: 'old', Path: 'p' }, { temp: 'new' })).toEqual({ temp: 'new', Path: 'p' });
  });
});

describe('runShellCommand', () => {
  it('explains a missing working directory instead of blaming the shell', async () => {
    const result = await runShellCommand('1', { shell: 'node', cwd: path.join(os.tmpdir(), 'no-such-folder-here') });
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^The folder it runs in doesn't exist: .*no-such-folder-here/);
  });

  it('runs in the home folder, not in the folder of the app, and says where it ran', async () => {
    const where = 'process.stdout.write(process.cwd())';
    expect(await runShellCommand(where, { shell: 'node' })).toMatchObject({ stdout: os.homedir(), folder: os.homedir() });
    expect(await runShellCommand(where, { shell: 'node', cwd: os.tmpdir() })).toMatchObject({ folder: os.tmpdir() });
  });

  it('names what it tried when a shell is not installed, and does not run anything twice', async () => {
    const original = [...SHELL_CANDIDATES.python];
    try {
      SHELL_CANDIDATES.python.splice(0, original.length, 'no-such-python-1.exe', 'no-such-python-2.exe');
      expect(await runShellCommand('1', { shell: 'python' })).toMatchObject({ code: 127, stderr: 'Could not find a "python" executable. Tried: no-such-python-1.exe, no-such-python-2.exe' });
      // The shape that used to fail while the command was running: not on
      // PATH, present as the second candidate, absent as the third.
      SHELL_CANDIDATES.python.splice(0, 2, 'no-such-python-1.exe', process.execPath, 'no-such-python-3.exe');
      const result = await runShellCommand('process.stdout.write("ran")', { shell: 'python' });
      expect(result.stderr).not.toContain('ENOENT');
    } finally {
      SHELL_CANDIDATES.python.splice(0, SHELL_CANDIDATES.python.length, ...original);
    }
  });

  it('returns only what the command itself printed when it fails', async () => {
    expect(await runShellCommand('process.exit(3)', { shell: 'node' })).toEqual({ stdout: '', stderr: '', code: 3, folder: os.homedir() });
  });

  it('stops a run at the time limit, says so, and takes what it started down with it', async () => {
    const pidFile = path.join(os.tmpdir(), `sr-child-${process.pid}.txt`);
    const command = `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']); require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(c.pid)); console.log('before'); setInterval(() => {}, 1000)`;
    const result = await runShellCommand(command, { shell: 'node', timeLimitMs: 1200 });
    expect(result.stdout).toContain('before');
    expect(result.stderr).toMatch(/^Stopped after 1 seconds?/);
    expect(result.code).not.toBe(0);
    const grandchild = Number(fs.readFileSync(pidFile, 'utf8'));
    await vi.waitFor(() => expect(() => process.kill(grandchild, 0)).toThrow(), 5000);
    fs.rmSync(pidFile);
  });

  it('says when the output was cut', async () => {
    const result = await runShellCommand(`process.stdout.write('x'.repeat(6 * 1024 * 1024)); setInterval(() => {}, 1000)`, { shell: 'node' });
    expect(result.stdout).toHaveLength(5 * 1024 * 1024);
    expect(result.stderr).toBe('Output was cut at 5 MB, and the command was stopped.');
  });

  it('survives a command that exits without reading its stdin', async () => {
    expect((await runShellCommand('process.exit(0)', { shell: 'node', stdin: 'x'.repeat(5000) })).code).toBe(0);
  });
});

describe.runIf(process.platform === 'win32')('real Windows shells', () => {
  const run = async (shell: ShellType, command: string, more = {}) => {
    const { stdout, stderr, code } = await runShellCommand(command, { shell, ...more });
    return { out: stdout.trim().replaceAll('\r\n', '\n'), err: stderr.trim(), code };
  };

  it('cmd: quotes, operators and %variables% work as typed', async () => {
    expect((await run('cmd', 'if exist "C:\\Windows" echo yes')).out).toBe('yes');
    expect((await run('cmd', 'echo a & echo "b & c"')).out.split(/\s*\n/)).toEqual(['a', '"b & c"']);
    expect((await run('cmd', 'echo %OS% & for %i in (1 2) do @echo %i!')).out.split(/\s*\n/)).toEqual(['Windows_NT', '1!', '2!']);
    expect((await run('cmd', 'exit 7')).code).toBe(7);
  });

  it('cmd: built-in commands print Ukrainian text', async () => {
    expect((await run('cmd', 'echo Привіт, їжаче')).out).toBe('Привіт, їжаче');
  });

  it('cmd: every line of a multi-line command runs', async () => {
    expect((await run('cmd', 'echo one\necho two')).out.split(/\s*\n/)).toEqual(['one', 'two']);
  });

  it("powershell: a program's own exit code comes through, other failures stay 1", async () => {
    expect((await run('powershell', 'cmd /c exit 5')).code).toBe(5);
    expect((await run('powershell', 'cmd /c exit 5 # note')).code).toBe(5);
    expect((await run('powershell', 'exit 4')).code).toBe(4);
    expect((await run('powershell', 'Get-Item C:\\no-such-item')).code).toBe(1);
    expect(await run('powershell', 'cmd /c exit 5; Write-Output "Привіт"')).toEqual({ out: 'Привіт', err: '', code: 0 });
  });
});

// The elevation wrapper without the elevation: same scripts, minus the one
// parameter that would open a UAC prompt.
describe.runIf(process.platform === 'win32')('elevation scripts', () => {
  const runScripts = async (command: ElevatedCommand) => {
    const base = path.join(os.tmpdir(), `sr-elevated-${process.pid}`);
    const encoded = Buffer.from(innerScript(command, `${base}.out`, `${base}.err`), 'utf16le').toString('base64');
    const outer = outerScript(encoded, `${base}.out`, `${base}.err`);
    expect(outer).toContain('-Verb RunAs');
    const { stdout } = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', outer.replace('-Verb RunAs ', '')], { env: process.env });
    expect(fs.existsSync(`${base}.out`)).toBe(false);
    return parseOutput(stdout);
  };

  it('brings back Ukrainian output, stderr and the real exit code', async () => {
    expect(await runScripts({ command: 'Write-Output "Привіт"' })).toEqual({ stdout: 'Привіт', stderr: '', code: 0 });
    expect((await runScripts({ command: 'cmd /c exit 5' }))?.code).toBe(5);
    const failed = await runScripts({ command: 'Get-Item C:\\no-such-item' });
    expect(failed?.code).toBe(1);
    expect(failed?.stderr).toContain('no-such-item');
  });

  it('tells a declined prompt from a command that failed', async () => {
    const outer = outerScript('', 'x.out', 'x.err');
    // What Start-Process does when the user answers No.
    const declined = `function Start-Process { throw 'The operation was canceled by the user.' }; ${outer}`;
    const { stdout } = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', declined], { env: process.env });
    expect(parseOutput(stdout)).toEqual({ stdout: '', stderr: 'The operation was canceled by the user.\nTo run it, choose Yes when Windows asks.', code: 1, stopReason: 'not-elevated' });
  });

  it('runs a command that ends in a comment, and explains one that does not parse or throws', async () => {
    expect(await runScripts({ command: "Write-Output 'it''s fine' # note" })).toMatchObject({ stdout: "it's fine", code: 0 });
    expect(await runScripts({ command: 'if (' })).toMatchObject({ code: 1, stderr: expect.stringMatching(/\S/) });
    expect(await runScripts({ command: 'throw "boom"' })).toMatchObject({ code: 1, stderr: expect.stringContaining('boom') });
  });

  it("passes the snippet's variables, stdin and working directory on", async () => {
    const result = await runScripts({ command: '"$env:MY_VAR|$(@($input).Count)|$(Get-Location)"', env: { MY_VAR: "it's" }, stdin: 'a\nb', cwd: 'C:\\Windows' });
    expect(result).toEqual({ stdout: "it's|2|C:\\Windows", stderr: '', code: 0 });
  });
});
