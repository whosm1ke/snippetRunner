// scheduleOverview.ts — pure "when does this schedule next fire?" math for
// the Schedule overview screen (ScheduleModal.tsx). `croner` (already a
// dependency of the main process's own scheduler.ts) is pure date math with
// no Node-specific APIs, so it works unmodified in the renderer bundle too
// — no IPC round trip needed just to answer "when's the next cron tick".
import { Cron } from 'croner';
import type { ScheduleConfig } from '@shared/types';

/**
 * Returns the next Date this schedule is expected to fire, or null if it's
 * disabled or malformed. Not exact to the second for interval/daily (the
 * real scheduler only checks every 30s), but that's the right precision to
 * show here — "in ~4h", not a false-precision timestamp.
 */
export function computeNextRun(schedule: ScheduleConfig | null, now: Date = new Date()): Date | null {
  if (!schedule || !schedule.enabled) return null;

  if (schedule.type === 'interval') {
    const intervalMs = schedule.intervalMinutes * 60000;
    const last = schedule.lastRunAt ? new Date(schedule.lastRunAt) : null;
    if (!last) return now; // never run — due on the next scheduler tick
    const due = new Date(last.getTime() + intervalMs);
    return due < now ? now : due;
  }

  if (schedule.type === 'daily') {
    const [h, m] = schedule.dailyTime.split(':').map(Number);
    const slotOn = (day: number) => new Date(now.getFullYear(), now.getMonth(), day, h, m, 0, 0);
    const todaySlot = slotOn(now.getDate());
    if (now < todaySlot) return todaySlot;
    // The same rule as the scheduler's own (isScheduleDue in main/scheduler.ts):
    // today's slot is done with if lastRunAt is at or past it. Main also stores
    // the slot there when a schedule is switched on after it, so that one waits
    // for tomorrow. Otherwise it was missed, and is caught up at the next tick.
    const handled = schedule.lastRunAt !== null && new Date(schedule.lastRunAt) >= todaySlot;
    return handled ? slotOn(now.getDate() + 1) : now;
  }

  if (schedule.type === 'cron') {
    try {
      return new Cron(schedule.cronExpr, { paused: true }).nextRun(now); // paused: only worked out, never started
    } catch {
      return null; // malformed expression: the screen says "never"
    }
  }

  return null;
}

export function scheduleDescription(schedule: ScheduleConfig): string {
  if (schedule.type === 'interval') return schedule.intervalMinutes === 1 ? 'every minute' : `every ${schedule.intervalMinutes} minutes`;
  if (schedule.type === 'daily') return `daily at ${schedule.dailyTime}`;
  return `cron ${schedule.cronExpr}`;
}

/** One line of the Schedule screen; `item` is what its buttons act on. */
export interface ScheduledRow<T> {
  item: T;
  /** Null when it never comes: a cron expression that is malformed, or names a day like 30 February. */
  nextRun: Date | null;
  description: string;
}

/** Everything in `items` that runs on a schedule, soonest first; what never comes goes last. */
export function scheduledRows<T extends { schedule: ScheduleConfig | null }>(items: T[], now?: Date): ScheduledRow<T>[] {
  return items
    .flatMap((item) => {
      if (!item.schedule?.enabled) return [];
      const nextRun = computeNextRun(item.schedule, now);
      return [{ item, nextRun, description: nextRun ? scheduleDescription(item.schedule) : `the cron expression “${item.schedule.cronExpr}” is not valid` }];
    })
    .sort((a, b) => (a.nextRun?.getTime() ?? Infinity) - (b.nextRun?.getTime() ?? Infinity) || 0);
}
