// search.ts — "which of these match what was typed, best first" for the main
// list and the command palette. Fuzzy matching (fuse.js) needs a few
// characters to be useful: with one or two, almost everything is "close", so
// the fuzzy search is told to ignore such short matches — which on its own
// makes every 1–2 character query match nothing at all ("ip", "ls", "gh").
// Short queries therefore use a plain "contains" search instead.
import Fuse, { type IFuseOptions } from 'fuse.js';
import type { Snippet } from '@shared/types';

/** Queries shorter than this use the plain "contains" search. Equal to the snippet search's own minMatchCharLength — see SNIPPET_SEARCH_OPTIONS. */
const MIN_FUZZY_LENGTH = 3;

// Every option below was tuned against this app's own default 42-snippet
// library, not left at Fuse's defaults (0.6 threshold, no minMatchCharLength):
// - `ignoreLocation: true` is required, not optional — Fuse's default
//   location-sensitive scoring only looks near the *start* of a field, so a
//   word appearing late in a long multi-step `command` string scored as no
//   match at all.
// - `minMatchCharLength: 3` keeps a short/common-letter typo (e.g. "gti")
//   from fuzzy-matching 20+ unrelated snippets by coincidence.
// - `threshold: 0.35` is the tightest value that still caught realistic
//   single-typo queries ("staus"→status, "netowrk"→network) without also
//   matching unrelated ones.
// `steps` alongside `command` is belt-and-suspenders: storage/snippets.ts
// keeps `command` populated (joined from `steps`) for a sequence.
const SNIPPET_SEARCH_OPTIONS: IFuseOptions<Snippet> = {
  ignoreLocation: true,
  minMatchCharLength: MIN_FUZZY_LENGTH,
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

/** Case-insensitive "contains" search over `fieldsOf(item)`, most important field first: a match in an earlier field ranks higher, and within a field one at the start of the text, then one at the start of a word, beats one in the middle. Ties keep the list's own order. */
export function rankByContains<T>(list: T[], query: string, fieldsOf: (item: T) => (string | null | undefined)[]): T[] {
  const q = query.toLowerCase();
  const scored: { item: T; score: number }[] = [];
  for (const item of list) {
    let best = Infinity;
    fieldsOf(item).forEach((field, fieldIndex) => {
      const text = (field || '').toLowerCase();
      const at = text.indexOf(q);
      if (at < 0) return;
      const atWordStart = text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(q));
      best = Math.min(best, fieldIndex * 3 + (at === 0 ? 0 : atWordStart ? 1 : 2));
    });
    if (best < Infinity) scored.push({ item, score: best });
  }
  return scored.sort((a, b) => a.score - b.score).map((s) => s.item);
}

/** The main list's search: `query` must already be trimmed and non-empty. */
export function searchSnippets(list: Snippet[], query: string): Snippet[] {
  if (query.length < MIN_FUZZY_LENGTH) {
    return rankByContains(list, query, (s) => [s.name, s.tag, s.command, ...(s.steps || []), s.cwd, s.notes]);
  }
  return new Fuse(list, SNIPPET_SEARCH_OPTIONS).search(query).map((r) => r.item);
}

/** What the command palette searches: a visible label plus hidden keywords. */
export interface LabelledItem {
  label: string;
  keywords: string;
}

export function searchLabelled<T extends LabelledItem>(list: T[], query: string): T[] {
  if (!query) return list;
  if (query.length < MIN_FUZZY_LENGTH) return rankByContains(list, query, (i) => [i.label, i.keywords]);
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
