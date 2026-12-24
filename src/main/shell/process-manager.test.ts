// Background processes, started for real as small Node.js scripts.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import os from 'node:os';
import type { ProcessOutputEvent, ProcessStatusEvent } from '@shared/types';
import { setWindowSender } from '../window-push';
import { SHELL_CANDIDATES } from './exec';
import { listProcesses, restartProcess, startProcess, stopAll, stopProcess, type StartProcessOptions } from './process-manager';

let events: ProcessStatusEvent[] = [];
let output = '';
const statuses = (): string[] => events.map((e) => e.status);
const pids = (): number[] => events.flatMap((e) => (e.status === 'running' && e.pid ? [e.pid] : []));
const isAlive = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const start = (command: string, more: Partial<StartProcessOptions> = {}) => startProcess({ snippetId: 'bg', command, shellType: 'node', env: null, ...more });
const until = (check: () => void) => vi.waitFor(check, 5000);
const FOREVER = 'setInterval(() => {}, 1000)';

beforeEach(() => {
  events = [];
  output = '';
  setWindowSender((channel, payload) => {
    if (channel === 'process-status') events.push(payload as ProcessStatusEvent);
    else output += (payload as ProcessOutputEvent).chunk;
  });
});
afterEach(() => stopAll());
afterAll(() => setWindowSender(null));

describe('background processes', () => {
  it('can be started again after a start that failed', async () => {
    start('1', { cwd: `${os.tmpdir()}/no-such-folder-here` });
    expect(events.at(-1)).toMatchObject({ status: 'error', message: expect.stringContaining("The folder it runs in doesn't exist") });
    expect(start(FOREVER)).toEqual({ ok: true });
    await until(() => expect(statuses()).toContain('running'));
  });

  it('two quick restarts leave one process, and Stop ends it', async () => {
    start(FOREVER);
    await until(() => expect(pids()).toHaveLength(1));
    await Promise.all([restartProcess('bg'), restartProcess('bg')]);
    await until(() => expect(pids().length).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(pids()).toHaveLength(2); // the first one and its one replacement
    await stopProcess('bg');
    await until(() => expect(pids().filter(isAlive)).toEqual([]));
  });

  it('Stop during a restart wins', async () => {
    start(FOREVER);
    await until(() => expect(pids()).toHaveLength(1));
    await Promise.all([restartProcess('bg'), stopProcess('bg')]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(pids().filter(isAlive)).toEqual([]);
    expect(listProcesses()).toEqual([]);
  });

  it('Stop while waiting to restart after a crash says "stopped"', async () => {
    start('process.exit(3)', { autoRestart: true });
    await until(() => expect(statuses().at(-1)).toBe('restarting'));
    expect(listProcesses()[0].status).toBe('restarting');
    await stopProcess('bg');
    expect(statuses().at(-1)).toBe('stopped');
  });

  it('keeps characters whole when they arrive in two pieces', async () => {
    start("const b = Buffer.from('Привіт'); process.stdout.write(b.subarray(0, 3)); setTimeout(() => process.stdout.write(b.subarray(3)), 150)");
    await until(() => expect(statuses()).toContain('exited'));
    await until(() => expect(output).toBe('Привіт'));
  });

  it("adds the snippet's variables to the normal environment, and feeds it its stdin", async () => {
    start("process.stdin.on('data', (d) => process.stdout.write(process.env.MINE + '|' + Object.keys(process.env).length + '|' + d))", { env: { MINE: 'yes' }, stdin: 'hello' });
    await until(() => expect(output).toMatch(/hello$/));
    const [mine, count] = output.split('|');
    expect(mine).toBe('yes');
    expect(Number(count)).toBeGreaterThanOrEqual(Object.keys(process.env).length);
  });

  it('runs an SSH snippet with its connection details, and says so when there are none', async () => {
    start('uptime', { shellType: 'ssh' });
    expect(events.at(-1)).toMatchObject({ status: 'error', message: 'This snippet has no SSH host configured.' });
    // Node.js standing in for ssh.exe: it rejects ssh's options, which is
    // enough to see that the right command line was started.
    const original = [...SHELL_CANDIDATES.ssh];
    SHELL_CANDIDATES.ssh.splice(0, original.length, process.execPath);
    try {
      start('uptime', { shellType: 'ssh', ssh: { host: 'example.invalid', port: 22, username: 'me', identityFile: null } });
      await until(() => expect(output).toContain('-o'));
    } finally {
      SHELL_CANDIDATES.ssh.splice(0, 1, ...original);
    }
  });
});
