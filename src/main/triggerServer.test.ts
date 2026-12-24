// The HTTP trigger server over real requests to a free local port.
import fs from 'node:fs';
import net, { type AddressInfo } from 'node:net';
import { app } from 'electron';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isTriggerServerRunning, startTriggerServer, stopTriggerServer } from './triggerServer';
import { updateAppSettings } from './storage/app-settings';
import { readSnippets, writeSnippets } from './storage/snippets';
import { readGroups, writeGroups } from './storage/groups';

const dir = app.getPath('userData');
let port = 0;
const post = async (path: string, body?: string): Promise<{ status: number; body: Record<string, unknown> }> => {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'X-Trigger-Token': 'T', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

beforeEach(async () => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  port = (probe.address() as AddressInfo).port;
  await new Promise((resolve) => probe.close(resolve));
  updateAppSettings((s) => ({ ...s, trigger: { enabled: true, port, token: 'T' } }));
  writeSnippets([
    { id: 'echo', name: 'echo', shell: 'node', command: "process.exit('{{port}}' === '8080' ? 0 : 3)" },
    { id: 'slow', name: 'slow', shell: 'node', command: 'setTimeout(() => {}, 400)' },
  ]);
});
afterEach(() => stopTriggerServer());
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('trigger server', () => {
  it('says honestly whether it is listening', async () => {
    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(port, '127.0.0.1', resolve));
    expect(await startTriggerServer(port)).toBe(false);
    expect(isTriggerServerRunning()).toBe(false);
    await new Promise((resolve) => blocker.close(resolve));
    expect(await startTriggerServer(port)).toBe(true);
    expect(isTriggerServerRunning()).toBe(true);
  });

  it('accepts numbers in the JSON body, as strings always were', async () => {
    await startTriggerServer(port);
    for (const body of ['{"values":{"port":8080}}', '{"port":"8080"}']) {
      expect(await post('/run/echo', body)).toEqual({ status: 200, body: { ok: true, snippetId: 'echo', exitCode: 0 } });
    }
    expect((await post('/run/echo?port=1')).body.exitCode).toBe(3);
    expect((await post('/run/echo')).status).toBe(422);
  });

  it('answers a broken request with a reason', async () => {
    await startTriggerServer(port);
    expect((await post('/run/%E0%A4%A')).status).toBe(400);
    expect(await post('/run/echo', JSON.stringify({ a: 'x'.repeat(200000) }))).toEqual({ status: 400, body: { ok: false, error: 'Invalid request body: Request body too large' } });
    expect((await post('/run/nobody')).status).toBe(404);
    expect((await post('//')).status).toBe(404);
  });

  it('keeps edits saved while a triggered run or group was in progress', async () => {
    writeGroups([{ id: 'g', name: 'g', snippetIds: ['slow', 'gone'] }]);
    await startTriggerServer(port);
    const both = Promise.all([post('/run/slow'), post('/run-group/g')]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    writeSnippets([...readSnippets(), { id: 'new', name: 'new' }]);
    expect((await both).map((r) => r.status)).toEqual([200, 200]);
    expect(readSnippets().map((s) => [s.id, s.runCount])).toEqual([['echo', 0], ['slow', 2], ['new', 0]]);
    expect(readGroups()[0].runCount).toBe(1);
  });
});
