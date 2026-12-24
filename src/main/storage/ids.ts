// storage/ids.ts — hand-edited entries may have no `id`. The sanitizers
// invent one, but a fresh one on every read: whoever then looks the entry up
// again by id (a finished run, the scheduler) would never find it. So a read
// that had to invent ids saves them right away.
export function keepInventedIds(rawEntries: unknown[], save: () => void): void {
  const hasId = (e: unknown): boolean => Boolean(e) && typeof e === 'object' && (e as { id?: unknown }).id != null;
  if (rawEntries.every(hasId)) return;
  try {
    save();
  } catch {
    // Already reported by writeJsonFileAtomic(); the read itself is still good.
  }
}
