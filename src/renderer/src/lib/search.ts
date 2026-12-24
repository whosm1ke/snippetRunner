// search.ts — "which of these match what was typed, best first" for the main
// list and the command palette. What contains the typed words comes first and
// alone. Only when nothing does is it taken for a typo, and the fuzzy search
// (fuse.js) looks for something close: run on every query, it added "Battery
// status" and "Recent Windows updates" to a search for "ping".
import Fuse, { type IFuseOptions } from 'fuse.js';
import type { Snippet } from '@shared/types';

/** In three characters one may be wrong, and then almost everything is "close": "say" found eight snippets that have nothing to do with it. A query shorter than this is never taken for a typo. */
const MIN_FUZZY_LENGTH = 4;

// Every option below was tuned against this app's own default 42-snippet
// library, not left at Fuse's defaults (0.6 threshold, no minMatchCharLength):
// - `ignoreLocation: true` is required, not optional — Fuse's default
//   location-sensitive scoring only looks near the *start* of a field, so a
//   word appearing late in a long multi-step `command` string scored as no
//   match at all.
// - `minMatchCharLength: 3` ignores one or two letters in a row that match
//   by coincidence.
// - `threshold: 0.35` is the tightest value that still caught realistic
//   single-typo queries ("staus"→status, "netowrk"→network) without also
//   matching unrelated ones.
// `steps` alongside `command` is belt-and-suspenders: storage/snippets.ts
// keeps `command` populated (joined from `steps`) for a sequence.
const SNIPPET_SEARCH_OPTIONS: IFuseOptions<Snippet> = {
  ignoreLocation: true,
  minMatchCharLength: 3,
  threshold: 0.35,
  keys: [
    { name: 'name', weight: 2 },
    { name: 'tag', weight: 1.5 },
    { name: 'command', weight: 1 },
    { name: 'steps', weight: 1 },
    { name: 'cwd', weight: 0.5 },
    { name: 'notes', weight: 0.5 },
  ],
};

/** How well `word` fits the fields of an item, 0 the best, Infinity not at all: a match in an earlier field ranks higher, and within a field one at the start of the text, then one at the start of a word, beats one in the middle. */
function scoreOf(word: string, fields: string[]): number {
  let best = Infinity;
  fields.forEach((text, fieldIndex) => {
    const at = text.indexOf(word);
    if (at < 0) return;
    const atWordStart = text.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(word));
    best = Math.min(best, fieldIndex * 3 + (at === 0 ? 0 : atWordStart ? 1 : 2));
  });
  return best;
}

/** Case-insensitive "contains" search over `fieldsOf(item)`, most important field first. Every word has to be somewhere in the item; the query as it was typed, spaces included, ranks above its words apart. Ties keep the list's own order. */
export function rankByContains<T>(list: T[], query: string, fieldsOf: (item: T) => (string | null | undefined)[]): T[] {
  const whole = query.toLowerCase();
  const words = whole.split(/\s+/).filter(Boolean);
  const scored: { item: T; score: number }[] = [];
  for (const item of list) {
    const fields = fieldsOf(item).map((field) => (field || '').toLowerCase());
    const apart = words.reduce((sum, word) => sum + scoreOf(word, fields), 0) / words.length;
    const score = Math.min(scoreOf(whole, fields), words.length > 1 ? apart + 1 : apart);
    if (score < Infinity) scored.push({ item, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((s) => s.item);
}

/** The main list's search: `query` must already be trimmed and non-empty. */
export function searchSnippets(list: Snippet[], query: string): Snippet[] {
  const found = rankByContains(list, query, (s) => [s.name, s.tag, s.command, ...(s.steps || []), s.cwd, s.notes]);
  if (found.length > 0 || query.length < MIN_FUZZY_LENGTH) return found;
  return new Fuse(list, SNIPPET_SEARCH_OPTIONS).search(query).map((r) => r.item);
}

/** What the command palette searches: a visible label plus hidden keywords. */
export interface LabelledItem {
  label: string;
  keywords: string;
}

export function searchLabelled<T extends LabelledItem>(list: T[], query: string): T[] {
  if (!query) return list;
  const found = rankByContains(list, query, (i) => [i.label, i.keywords]);
  if (found.length > 0 || query.length < MIN_FUZZY_LENGTH) return found;
  return new Fuse(list, {
    ignoreLocation: true,
    minMatchCharLength: 2,
    threshold: 0.35,
    keys: [
      { name: 'label', weight: 2 },
      { name: 'keywords', weight: 1 },
    ],
  }).search(query).map((r) => r.item);
}
