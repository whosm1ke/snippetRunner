// storage/run-stats.ts — which run stats win when the window saves a whole
// list. The window edits its own copy of snippets/groups/pipelines and sends
// all of it back, so a copy taken before a scheduled or triggered run would
// otherwise roll that run's `lastRunAt`/`runCount` back — and a rolled-back
// `schedule.lastRunAt` makes the scheduler run the job a second time.
import type { ScheduleConfig } from '@shared/types';

interface WithStats {
  id: string;
  runCount?: number;
  lastRunAt?: string | null;
  schedule: ScheduleConfig | null;
}

/** The later of two ISO timestamps. An unreadable one, or one from the future (the clock was changed), never wins: it would stop a schedule until that date. */
export function laterOf(a: string | null | undefined, b: string | null | undefined, now = new Date()): string | null {
  const time = (iso: string | null | undefined): number => {
    const t = iso ? new Date(iso).getTime() : NaN;
    return Number.isFinite(t) && t <= now.getTime() ? t : -Infinity;
  };
  const ta = time(a);
  const tb = time(b);
  if (ta === -Infinity && tb === -Infinity) return null;
  return (tb > ta ? b : a) as string;
}

/** A schedule that has just been switched on or changed: a daily one counts its slots from now on (see ScheduleConfig.activeFrom). */
export function startCounting(schedule: ScheduleConfig, now = new Date()): ScheduleConfig {
  return schedule.enabled && schedule.type === 'daily' ? { ...schedule, activeFrom: now.toISOString() } : schedule;
}

function mergeSchedule(incoming: ScheduleConfig | null, saved: ScheduleConfig | null, now: Date): ScheduleConfig | null {
  if (!incoming) return null;
  if (!saved) return startCounting(incoming, now);
  const merged = { ...incoming, lastRunAt: laterOf(incoming.lastRunAt, saved.lastRunAt, now) };
  const unchanged = saved.enabled && saved.type === incoming.type && saved.dailyTime === incoming.dailyTime;
  if (!unchanged) return startCounting(merged, now);
  return saved.activeFrom ? { ...merged, activeFrom: saved.activeFrom } : merged;
}

/** `incoming` with the run stats of the same-id entries in `saved` kept whenever those are newer. Everything else in `incoming` is the user's edit and wins. */
export function mergeRunStats<T extends WithStats>(incoming: T[], saved: T[], now = new Date()): T[] {
  const savedById = new Map(saved.map((s) => [s.id, s]));
  return incoming.map((item) => {
    const old = savedById.get(item.id);
    if (!old) return { ...item, schedule: mergeSchedule(item.schedule, null, now) };
    const merged: T = { ...item, schedule: mergeSchedule(item.schedule, old.schedule, now) };
    if ('runCount' in item) merged.runCount = Math.max(item.runCount || 0, old.runCount || 0);
    if ('lastRunAt' in item) merged.lastRunAt = laterOf(item.lastRunAt, old.lastRunAt, now);
    return merged;
  });
}
