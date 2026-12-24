// triggerServer.ts — the optional external-trigger HTTP server: lets a
// local script, a CI job, or a scheduled task on this same machine kick off
// a snippet with `POST http://127.0.0.1:<port>/run/<snippetId>`, or a whole
// saved Group with `POST .../run-group/<groupId>` (token in either the
// `X-Trigger-Token` header or a `?token=` query param). Off by default
// (Settings → Triggers); start()/stop() are the only two entry points
// `ipc.ts` needs.
//
// Deliberately plain `node:http`, not Express or anything from npm — two
// routes, one auth check, no reason to add a dependency for it. Bound to
// 127.0.0.1 explicitly (never '0.0.0.0') so this is reachable only from the
// same machine, never the network — the token is the only gate beyond that,
// and there is no "is this command dangerous" check on what a trigger runs,
// same as every other unattended path in this app (scheduler, run-after,
// batch/group/pipeline runs) — see CLAUDE.md.
import http from 'node:http';
import { Notification } from 'electron';
import { readAppSettings } from './storage/app-settings';
import { findSnippet } from './storage/snippets';
import { readGroups, recordGroupRun } from './storage/groups';
import { runUnattended } from './unattendedRun';
import { StorageError } from './json-file';
import { sanitizeParamValues } from '@shared/types';
import type { ParamValues } from '@shared/types';

let server: http.Server | null = null;

function tokenFromRequest(req: http.IncomingMessage, url: URL): string | null {
  const header = req.headers['x-trigger-token'];
  if (typeof header === 'string' && header) return header;
  return url.searchParams.get('token');
}

/** Every non-`token` query param becomes a `{{name}}` override — the simplest "set this before execution" path for a caller that can't easily send a JSON body (a scheduled task's plain URL, a one-line curl). */
function paramValuesFromQuery(url: URL): ParamValues {
  const raw: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) {
    if (k === 'token') continue;
    raw[k] = v;
  }
  return sanitizeParamValues(raw);
}

/** A group-run request's JSON body values, keyed one level deeper than a single-snippet run's: `{ "<snippetId>": { "<placeholder>": "<value>" }, ... }` — each snippet's own values sanitized the same way a single snippet's own `values` object is. */
function sanitizeGroupValuesBody(raw: unknown): Record<string, ParamValues> {
  const out: Record<string, ParamValues> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [snippetId, perSnippetValues] of Object.entries(raw as Record<string, unknown>)) {
    const sanitized = sanitizeParamValues(perSnippetValues);
    if (sanitized) out[snippetId] = sanitized;
  }
  return out;
}

const MAX_BODY_BYTES = 65536;

/** Reads and JSON-parses the request body, capped well above any real values payload — `null` for an empty body, throws for anything oversized or malformed so the caller can turn that into a clear 400. */
function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // The rest is still read, just not kept: closing the connection on a
      // client in the middle of sending would lose the answer saying why.
      if (size > MAX_BODY_BYTES) reject(new Error('Request body too large'));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) return;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

/** The id from a URL path, or null if its %-encoding is broken. */
function decodeId(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
}

/**
 * Runs every snippet in `group` (skipping any dangling id, same as every
 * other place a group is resolved into a runnable list), resolving each
 * one's own `{{placeholder}}`s against, in order: that snippet's own entry
 * in `perSnippetOverrides` (the JSON body's per-snippet dictionary), then
 * `sharedOverrides` (query params — apply to whichever snippet in the group
 * actually has a matching name, so one `?environment=prod` can cover
 * several snippets at once), then a saved global variable. Individual
 * per-snippet notifications are suppressed (`runUnattended(..., false, ...)`)
 * in favor of one aggregate notification for the whole group run.
 */
async function handleGroupRun(groupId: string, req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
  const group = readGroups().find((g) => g.id === groupId);
  if (!group) {
    sendJson(res, 404, { ok: false, error: `No group with id "${groupId}"` });
    return;
  }

  const sharedOverrides = paramValuesFromQuery(url);
  let perSnippetOverrides: Record<string, ParamValues> = {};
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('application/json')) {
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: `Invalid request body: ${(err as Error).message}` });
      return;
    }
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const valuesSource = 'values' in body ? (body as { values: unknown }).values : body;
      perSnippetOverrides = sanitizeGroupValuesBody(valuesSource);
    }
  }

  if (!group.snippetIds.some((id) => findSnippet(id))) {
    sendJson(res, 422, { ok: false, error: 'This group has no snippets left to run.' });
    return;
  }

  const results: { snippetId: string; ok: boolean; exitCode?: number; skipped?: boolean; missing?: string[] }[] = [];
  for (const id of group.snippetIds) {
    // Looked up when its turn comes — see groupRunner.ts.
    const snippet = findSnippet(id);
    if (!snippet) continue;
    const merged = { ...(sharedOverrides || {}), ...(perSnippetOverrides[snippet.id] || {}) };
    const overrides = Object.keys(merged).length > 0 ? merged : undefined;
    // eslint-disable-next-line no-await-in-loop
    const outcome = await runUnattended(snippet, 'triggered', false, overrides);
    if (outcome.skipped) {
      results.push({ snippetId: snippet.id, ok: false, skipped: true, missing: outcome.missingVariables });
      continue;
    }
    results.push({ snippetId: snippet.id, ok: outcome.exitCode === 0, exitCode: outcome.exitCode });
  }
  recordGroupRun(group.id);

  try {
    if (Notification.isSupported()) {
      const okCount = results.filter((r) => r.ok).length;
      const skippedCount = results.filter((r) => r.skipped).length;
      const failCount = results.length - okCount - skippedCount;
      const parts = [`${okCount} ok`, failCount ? `${failCount} failed` : null, skippedCount ? `${skippedCount} skipped` : null].filter(Boolean);
      new Notification({ title: `${group.name || '(untitled group)'} ${failCount ? 'had failures' : 'finished'}`, body: `Triggered group: ${parts.join(', ')}.` }).show();
    }
  } catch (err) {
    console.error('Failed to show triggered-group notification:', err);
  }

  const anyIncomplete = results.some((r) => r.skipped || !r.ok);
  sendJson(res, anyIncomplete ? 207 : 200, { ok: !anyIncomplete, groupId, results });
}

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = URL.parse(req.url || '/', 'http://127.0.0.1'); // null instead of a throw for something like "//"
  const groupMatch = url && /^\/run-group\/([^/]+)$/.exec(url.pathname);
  const match = url && /^\/run\/([^/]+)$/.exec(url.pathname);

  if (req.method !== 'POST' || (!match && !groupMatch)) {
    sendJson(res, 404, { ok: false, error: 'Not found. POST /run/:snippetId or /run-group/:groupId' });
    return;
  }

  const { trigger } = readAppSettings();
  const provided = tokenFromRequest(req, url);
  if (!trigger.enabled || !provided || provided !== trigger.token) {
    sendJson(res, 401, { ok: false, error: 'Missing or invalid trigger token' });
    return;
  }

  const id = decodeId((match ?? groupMatch)![1]);
  if (id === null) {
    sendJson(res, 400, { ok: false, error: 'The id in the URL is not encoded correctly.' });
    return;
  }
  if (groupMatch) {
    await handleGroupRun(id, req, res, url);
    return;
  }

  const snippetId = id;
  const snippet = findSnippet(snippetId);
  if (!snippet) {
    sendJson(res, 404, { ok: false, error: `No snippet with id "${snippetId}"` });
    return;
  }

  // Values for this call specifically — set at the call site, not saved
  // anywhere. Query params first, then a JSON body's own `values` (or the
  // whole body, if it's a plain object) layered on top of those.
  let overrides = paramValuesFromQuery(url);
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('application/json')) {
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: `Invalid request body: ${(err as Error).message}` });
      return;
    }
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const valuesSource = 'values' in body ? (body as { values: unknown }).values : body;
      const bodyOverrides = sanitizeParamValues(valuesSource);
      if (bodyOverrides) overrides = { ...(overrides || {}), ...bodyOverrides };
    }
  }

  try {
    // Same rule as every other unattended path in this app — there's
    // nowhere to interactively prompt for a placeholder value from an HTTP
    // request, but a `{{name}}` resolves automatically against `overrides`
    // above (this call's own query params / JSON body) or a matching saved
    // global variable (Settings → Data → Manage variables), in that order.
    const outcome = await runUnattended(snippet, 'triggered', true, overrides);
    if (outcome.skipped) {
      sendJson(res, 422, {
        ok: false,
        error: `Missing value(s) for: ${outcome.missingVariables.join(', ')} — pass them as query params or a JSON body ({"values": {...}}), or set a global variable with that name.`,
      });
      return;
    }
    sendJson(res, 200, { ok: true, snippetId, exitCode: outcome.exitCode });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: String((err as Error).message || err) });
  }
}

/** Starts listening, and says whether it worked: the port may be taken, which Windows only reports a moment later. */
export function startTriggerServer(port: number): Promise<boolean> {
  stopTriggerServer();
  const starting = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('Trigger server request failed:', err);
      const error = err instanceof StorageError ? err.message : 'Internal error';
      if (!res.headersSent) sendJson(res, 500, { ok: false, error });
    });
  });
  server = starting;
  return new Promise((resolve) => {
    starting.once('listening', () => resolve(true));
    starting.on('error', (err) => {
      console.error(`Trigger server failed to start on port ${port}:`, err);
      if (server === starting) server = null;
      resolve(false);
    });
    starting.once('close', () => resolve(false)); // stopped before it got to listen
    starting.listen(port, '127.0.0.1');
  });
}

export function stopTriggerServer(): void {
  server?.close();
  server = null;
}

export function isTriggerServerRunning(): boolean {
  return server?.listening ?? false;
}

/** Called once at app startup — starts the server immediately if it was left enabled from a previous session. */
export function initTriggerServer(): void {
  const { trigger } = readAppSettings();
  if (trigger.enabled) void startTriggerServer(trigger.port);
}
