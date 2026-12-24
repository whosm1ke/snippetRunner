// storage/foreign-snippets.ts — turns a JSON array written by someone else
// (an exported file, a subscribed library's feed) into snippets of this
// library. Their ids belong to where they came from, so every entry gets a
// new one, and the links between them (run before / run after) have to
// follow — a link left as is would point at nothing, or at an unrelated
// local snippet that happens to have the same id.
import { sanitizeSnippet, updateSnippets } from './snippets';
import { skipPassedSlot } from './run-stats';
import { newId } from '@shared/id';
import { findOverlongField } from '@shared/snippetLimits';
import type { Snippet } from '@shared/types';

type RawSnippet = Record<string, unknown>;

/** Has a name and something to run. Keeps other arrays this app writes (history, variables, groups…) from being imported as blank snippets. */
function isSnippetLike(raw: unknown): raw is RawSnippet {
  if (!raw || typeof raw !== 'object') return false;
  const { name, command, steps } = raw as RawSnippet;
  const hasText = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
  return hasText(name) && (hasText(command) || (Array.isArray(steps) && steps.some(hasText)));
}

/**
 * `newIdFor` gets each entry's own id (undefined if it has none) and its
 * position in the file. Throws a message for the user if there is no snippet
 * in the array at all, or if one has a field too long to keep whole.
 */
export function adoptSnippets(entries: unknown[], newIdFor: (originalId: string | undefined, index: number) => string): Snippet[] {
  const usable = entries.map((raw, index) => ({ raw, index })).filter((e): e is { raw: RawSnippet; index: number } => isSnippetLike(e.raw));
  if (entries.length > 0 && usable.length === 0) throw new Error('There are no snippets in it: a snippet needs a name and a command.');

  const newIds = new Map<string, string>();
  const adopted = usable.map(({ raw, index }) => {
    const tooLong = findOverlongField(raw);
    if (tooLong) throw new Error(`Snippet "${String(raw.name).slice(0, 60)}" can't be added. ${tooLong}`);
    const originalId = raw.id == null ? undefined : String(raw.id);
    const id = newIdFor(originalId, index);
    if (originalId !== undefined && !newIds.has(originalId)) newIds.set(originalId, id);
    return { raw, id };
  });
  const follow = (link: unknown): string | null => (link == null ? null : (newIds.get(String(link)) ?? null));
  return adopted.map(({ raw, id }) => sanitizeSnippet({ ...raw, id, runBefore: follow(raw.runBefore), runAfterThis: follow(raw.runAfterThis) }));
}

/** Adds an exported file's snippets to the library. Always under fresh ids, so they can never overwrite existing ones — import is additive — and as the user's own: a row exported from a subscribed library must not be updated or removed by that library here. */
export function importSnippets(entries: unknown[]): { snippets: Snippet[]; importedCount: number } {
  const incoming = adoptSnippets(entries, () => newId('snip')).map((s) => ({ ...s, externalSource: null, schedule: s.schedule && skipPassedSlot(s.schedule) }));
  return { snippets: updateSnippets((existing) => [...existing, ...incoming]), importedCount: incoming.length };
}
