// saveSnippets.ts — how a form writes to the snippet library.
import type { Snippet } from '@shared/types';
import { persistSnippets } from '../../lib/snippetsStore';
import { state } from '../../../modules/state';

/**
 * Applies `change` to the library as it is right now and saves the result.
 *
 * "Right now" is the point: a run that finishes, or main writing a scheduled
 * run's stats, replaces `state.snippets` with a new array. A form that
 * changed the array it had seen when it was last drawn changed one nobody
 * saves any more, and the edit was gone without a word.
 *
 * Rejects if the file could not be written, with the library put back, so
 * trying again doesn't add the same snippet twice.
 */
export async function changeSnippets(change: (snippets: Snippet[]) => Snippet[]): Promise<void> {
  const list = state.snippets;
  const before = [...list];
  // In place: other parts of the window hold on to this array.
  list.splice(0, list.length, ...change(before));
  try {
    await persistSnippets(); // emits 'snippets-changed' — cards/tags/favorites redraw themselves
  } catch (err) {
    if (state.snippets === list) list.splice(0, list.length, ...before);
    throw err;
  }
}
