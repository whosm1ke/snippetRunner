// adoptList.ts — takes over a fresh copy of a saved list (the reply to a
// save, or a list the main process changed on its own) WITHOUT replacing the
// array or its objects. Open forms and running commands hold references to
// both across an await; swapping them out underneath used to make their next
// write land in a copy nobody saves — an edit or a whole new snippet
// disappeared if any run happened to finish while the editor was open.
interface Adoptable {
  id: string;
  runCount: number;
  lastRunAt: string | null;
  schedule: { lastRunAt: string | null } | null;
}

function later(a: string | null, b: string | null): string | null {
  if (!a || !b) return a || b;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

/** Makes `current` equal to `fresh`, in place. Run statistics never go backwards: a run can finish (or be scheduled) while the other side's copy is on its way. */
export function adoptList<T extends Adoptable>(current: T[], fresh: T[]): void {
  const known = new Map(current.map((item) => [item.id, item]));
  const next = fresh.map((item) => {
    const existing = known.get(item.id);
    if (!existing || existing === item) return item;
    const runCount = Math.max(existing.runCount || 0, item.runCount || 0);
    const lastRunAt = later(existing.lastRunAt, item.lastRunAt);
    const schedule = item.schedule && { ...item.schedule, lastRunAt: later(existing.schedule?.lastRunAt ?? null, item.schedule.lastRunAt) };
    return Object.assign(existing, item, { runCount, lastRunAt, schedule });
  });
  current.splice(0, current.length, ...next);
}
