// "Open in terminal" without opening one: spawn() is intercepted, and what it
// was asked to do is then run hidden, with the window left out.
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenTerminalPayload } from '@shared/types';
import { openTerminal } from './terminal';

interface Spawned {
  file: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  cwd?: string;
}
const { spawned } = vi.hoisted(() => ({ spawned: [] as Spawned[] }));
vi.mock('node:child_process', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:child_process')>();
  return {
    ...original,
    spawn: (file: string, args: string[], options: { env: NodeJS.ProcessEnv; cwd?: string }) => {
      spawned.push({ file, args, env: options.env, cwd: options.cwd });
      const child = Object.assign(new EventEmitter(), { unref: () => {} });
      setImmediate(() => child.emit('spawn'));
      return child;
    },
  };
});

beforeEach(() => (spawned.length = 0));
afterEach(() => vi.restoreAllMocks());

/** The script the new PowerShell window would run. */
const script = async (payload: OpenTerminalPayload): Promise<string> => {
  expect(await openTerminal(payload)).toEqual({ ok: true });
  return spawned.at(-1)!.env.SNIPPET_RUNNER_SCRIPT ?? '';
};
const runHidden = async (payload: OpenTerminalPayload): Promise<string> => {
  expect(await openTerminal(payload)).toEqual({ ok: true });
  const { file, args, env, cwd } = spawned.at(-1)!;
  const line = args.join(' ').replace('start ""', 'start "" /b /wait').replace(' /k ', ' /c ').replace(' -NoExit', '');
  return new Promise((resolve) => {
    const child = execFile(file, [line], { env, cwd, windowsHide: true, windowsVerbatimArguments: true }, (_err, stdout) => resolve(stdout.replaceAll('\r\n', '\n').trim()));
    child.stdin?.end();
  });
};

describe('openTerminal', () => {
  it('runs an SSH snippet on its host, never on this machine', async () => {
    expect(await openTerminal({ command: 'uptime', shell: 'ssh' })).toEqual({ ok: false, error: 'This snippet has no SSH host configured.' });
    const ssh = { host: 'example.invalid', port: 2222, username: 'me', identityFile: 'C:\\keys\\my key' };
    const text = await script({ command: 'echo "hi"', cwd: "/srv/it's", shell: 'ssh', ssh });
    expect(text).toMatch(/^& '[^']*ssh\.exe' '-t' '-p' '2222' '-i' 'C:\\keys\\my key' 'me@example\.invalid' /);
    expect(text).toContain('echo \\"hi\\"');
    expect(text).toContain('exec \\"${SHELL:-sh}\\" -l');
    expect(spawned.at(-1)!.cwd).toBeUndefined();
  });

  it('says why it cannot open instead of claiming it did', async () => {
    expect(await openTerminal({ command: 'x', cwd: `${os.tmpdir()}\\no-such-folder-here` })).toMatchObject({ ok: false, error: expect.stringContaining("doesn't exist") });
    expect(spawned).toEqual([]);
  });
});

describe.runIf(process.platform === 'win32')('what the window runs', () => {
  it('CMD: the whole command, in the window and in the right folder', async () => {
    expect(await runHidden({ shell: 'cmd', command: 'cd /d C:\\Windows && cd & echo "a & b"' })).toBe('C:\\Windows\n"a & b"');
  });

  it('PowerShell: also a command longer than cmd.exe accepts', async () => {
    expect(await runHidden({ shell: 'powershell', command: `'${'x'.repeat(4000)}'.Length; "it's"; $env:SNIPPET_RUNNER_SCRIPT` })).toBe("4000\nit's");
  });

  it('Node.js: runs in Node.js and stays there', async () => {
    const output = await runHidden({ shell: 'node', command: 'const a = "x y"; console.log(`<${a}>`, process.argv.length)' });
    expect(output).toContain('<x y> 1');
    expect(output).toContain('Welcome to Node.js'); // its prompt, open for more
  });

  it('works with no command at all', async () => {
    expect(await openTerminal({ shell: 'cmd' })).toEqual({ ok: true });
    expect(spawned.at(-1)!.args.join(' ')).toContain('start "" cmd.exe /k ');
    expect(await openTerminal({})).toEqual({ ok: true });
    expect(spawned.at(-1)!.args.join(' ')).toContain('start "" powershell.exe -NoExit ');
  });
});
