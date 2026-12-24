// selection.ts — which card stays selected when the visible list changes.

/**
 * The selected index for `ids`, the new visible order. The selection follows
 * its snippet wherever it moved to (pinning, sorting, an edit elsewhere);
 * if that snippet is gone, the neighbour that took its place is selected. A
 * changed search is different — its first result is the best match, and that
 * is what Enter should run. Under another tag there is no neighbour either:
 * the same position there is an unrelated snippet, so it starts at the top.
 */
export function nextSelectedIndex(ids: string[], previous: { id: string | null; index: number }, changed: 'search' | 'tag' | null): number {
  if (ids.length === 0) return -1;
  if (changed === 'search') return 0;
  const at = previous.id === null ? -1 : ids.indexOf(previous.id);
  if (at >= 0) return at;
  if (changed === 'tag') return 0;
  return Math.min(Math.max(previous.index, 0), ids.length - 1);
}
