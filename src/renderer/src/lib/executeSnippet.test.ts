import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snippet } from '@shared/types';
import { executeSnippet, overallResult } from './executeSnippet';

const api = { runCommand: vi.fn(), runSequence: vi.fn() };
beforeEach(() => {
  vi.stubGlobal('window', { electronAPI: api });
  api.runCommand.mockReset().mockResolvedValue({ code: 0, stdout: 'ok', stderr: '' });
  api.runSequence.mockReset().mockResolvedValue({ overallCode: 1, steps: [{ command: 'a', code: 0, stdout: 'one', stderr: '' }, { command: 'b', code: 1, stdout: '', stderr: 'boom' }] });
});

const ssh = { host: 'h', port: 22, username: 'u', identityFile: null };
const snip = (o: Partial<Snippet>): Snippet =>
  ({ id: 's', name: 'S', command: 'cmd', steps: null, cwd: 'C:\\x', shell: 'ssh', elevated: true, env: [{ key: 'A', value: '1' }], stdin: 'in', stopOnStepError: true, ssh, ...o }) as Snippet;

describe('executeSnippet', () => {
  it('passes every setting of a single command on', async () => {
    await executeSnippet(snip({}), { debug: true });
    expect(api.runCommand).toHaveBeenCalledWith({ command: 'cmd', snippetId: 's', snippetName: 'S', cwd: 'C:\\x', shell: 'ssh', elevated: true, env: [{ key: 'A', value: '1' }], stdin: 'in', ssh, debug: true });
  });
  it('passes every setting of a sequence on', async () => {
    const exec = await executeSnippet(snip({ steps: ['a', 'b', 'c'] }));
    expect(api.runSequence).toHaveBeenCalledWith({ steps: ['a', 'b', 'c'], stopOnError: true, snippetId: 's', snippetName: 'S', cwd: 'C:\\x', shell: 'ssh', elevated: true, env: [{ key: 'A', value: '1' }], ssh });
    expect(overallResult(exec)).toEqual({ code: 1, stdout: 'one\n', stderr: 'boom' });
  });
  it('turns a request that failed into a failed run that says why', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.runCommand.mockRejectedValue(new Error("Error invoking remote method 'run-command': Error: disk full"));
    expect(overallResult(await executeSnippet(snip({})))).toEqual({ code: 1, stdout: '', stderr: 'Could not run this snippet: disk full' });
  });
});
