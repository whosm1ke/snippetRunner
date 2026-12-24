// storage/libraries.ts — subscribed external snippet libraries: a saved
// list of URLs ({id, url, name, lastSyncedAt, lastSyncCount}) plus the sync
// itself, which fetches a URL, sanitizes what comes back through the exact
// same SnippetSchema every other snippet goes through, and merges it into
// the local library. The fetch happens here (main process) rather than the
// renderer specifically because production index.html's CSP has no
// `connect-src` override — it inherits `default-src 'self'`, which blocks
// a renderer-side fetch() to any external host outright.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { LIBRARIES_FILE } from '../paths';
import { readJsonFileSafe, writeJsonFileAtomic, stripBom } from '../json-file';
import { fetchText } from '../fetch-text';
import { readSnippets, updateSnippets } from './snippets';
import { adoptSnippets } from './foreign-snippets';
import { keepInventedIds } from './ids';
import type { Library, Snippet } from '@shared/types';
import { LibrarySchema } from '@shared/types';

const MAX_SNIPPETS_PER_LIBRARY = 200;

/** Thin, still-exported wrapper around LibrarySchema.parse(). */
export function sanitizeLibrary(l: unknown): Library {
  return LibrarySchema.parse(l);
}

export function readLibraries(): Library[] {
  if (!fs.existsSync(LIBRARIES_FILE)) return [];
  const parsed = readJsonFileSafe<Library[]>(LIBRARIES_FILE, [], Array.isArray);
  const libraries = parsed.map(sanitizeLibrary);
  keepInventedIds(parsed, () => { writeLibraries(libraries); });
  return libraries;
}

export function writeLibraries(libraries: unknown): Library[] {
  const sanitized = Array.isArray(libraries) ? libraries.map(sanitizeLibrary) : [];
  writeJsonFileAtomic(LIBRARIES_FILE, sanitized);
  return sanitized;
}

/** The main process's own way to change the subscription list — same contract as snippets.ts's updateSnippets(). */
function updateLibraries(mutate: (libraries: Library[]) => Library[]): Library[] {
  return writeLibraries(mutate(readLibraries()));
}

const idPrefix = (url: string): string => `ext-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 10)}-`;

/** True for a row this library itself put in. `externalSource` alone isn't enough: a copy the user made of such a row carries it too, and that copy is theirs. */
function isLibraryRow(snippet: Snippet, url: string): boolean {
  return snippet.externalSource === url && snippet.id.startsWith(idPrefix(url));
}

/** Gives each entry a stable id from the library's URL plus its own `id`, or its position if it has none (`ext-<urlHash>-<originalId>`), so re-syncing updates the same rows. A repeated one gets a "~2" suffix — two rows may never share an id. */
function stableIds(entries: unknown[], url: string): (originalId: string | undefined, index: number) => string {
  const taken = new Set<string>();
  // An entry's own id wins over another entry's position ("3" vs. the 4th).
  const own = new Set(entries.map((e) => (e as { id?: unknown } | null)?.id).filter((id) => id != null).map(String));
  return (originalId, index) => {
    const base = originalId ?? (own.has(String(index)) ? `${index}~at` : String(index));
    let candidate = base;
    for (let n = 2; taken.has(candidate); n++) candidate = `${base}~${n}`;
    taken.add(candidate);
    return idPrefix(url) + candidate;
  };
}

async function fetchLibrary(url: string): Promise<Snippet[]> {
  const text = await fetchText(url);
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch {
    throw new Error('Response was not valid JSON');
  }
  if (!Array.isArray(json)) throw new Error('Response must be a JSON array of snippets');
  const entries = json.slice(0, MAX_SNIPPETS_PER_LIBRARY);
  return adoptSnippets(entries, stableIds(entries, url)).map((s) => ({ ...s, externalSource: url }));
}

/**
 * Puts a freshly fetched library into the local one: its rows are updated in
 * place of the previous ones, and those no longer in the feed are dropped —
 * this mirrors the source, not everything ever seen from it. What the user
 * did with a row here stays: pin, run stats, and its schedule. A schedule
 * that comes with a NEW row arrives switched off: subscribing to a list of
 * snippets is not a request to start running them.
 */
function mergeLibrary(url: string, incoming: Snippet[]): Snippet[] {
  return updateSnippets((existing) => {
    const previousById = new Map(existing.filter((s) => isLibraryRow(s, url)).map((s) => [s.id, s]));
    const rows = incoming.map((row) => {
      const previous = previousById.get(row.id);
      if (!previous) return { ...row, pinned: false, runCount: 0, lastRunAt: null, schedule: row.schedule && { ...row.schedule, enabled: false, lastRunAt: null } };
      return { ...row, pinned: previous.pinned, runCount: previous.runCount, lastRunAt: previous.lastRunAt, schedule: previous.schedule };
    });
    return [...existing.filter((s) => !isLibraryRow(s, url)), ...rows];
  });
}

export interface LibrarySync {
  libraries: Library[];
  snippets: Snippet[];
  count: number;
}

/** Subscribes to a new library URL and brings its snippets in. */
export async function addLibrary(rawUrl: string): Promise<LibrarySync> {
  const url = rawUrl.trim();
  if (!url) throw new Error('Enter a URL first');
  const assertNew = (): void => {
    if (readLibraries().some((l) => l.url === url)) throw new Error('Already subscribed to that URL');
  };
  assertNew();
  const incoming = await fetchLibrary(url);
  assertNew(); // a second click may have finished first
  const snippets = mergeLibrary(url, incoming);
  const library = sanitizeLibrary({ url, name: new URL(url).host, lastSyncedAt: new Date().toISOString(), lastSyncCount: incoming.length });
  return { libraries: updateLibraries((list) => [...list, library]), snippets, count: incoming.length };
}

/** Re-fetches a subscribed library. */
export async function syncLibrary(libraryId: string): Promise<LibrarySync> {
  const find = (): Library => {
    const library = readLibraries().find((l) => l.id === libraryId);
    if (!library) throw new Error('That subscription was already removed');
    return library;
  };
  const { url } = find();
  const incoming = await fetchLibrary(url);
  find(); // unsubscribed while the request was running — don't bring its snippets back
  const snippets = mergeLibrary(url, incoming);
  const stamp = { lastSyncedAt: new Date().toISOString(), lastSyncCount: incoming.length };
  return { libraries: updateLibraries((list) => list.map((l) => (l.id === libraryId ? { ...l, ...stamp } : l))), snippets, count: incoming.length };
}

/** Drops the subscription and every row this library itself put in. */
export function removeLibrary(libraryId: string): { libraries: Library[]; snippets: Snippet[] } {
  const target = readLibraries().find((l) => l.id === libraryId);
  const libraries = updateLibraries((list) => list.filter((l) => l.id !== libraryId));
  if (!target) return { libraries, snippets: readSnippets() };
  return { libraries, snippets: updateSnippets((snippets) => snippets.filter((s) => !isLibraryRow(s, target.url))) };
}
