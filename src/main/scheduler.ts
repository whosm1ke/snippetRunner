// scheduler.ts — runs snippets in the background on their configured
// schedule (interval / daily / cron). There is no "skip if dangerous" check
// here — a scheduled command runs exactly like a manually-run one; the user
// who enabled the schedule is trusted to know what they turned on.
import { Cron } from 'croner';
import { readSnippets, updateSnippets } from './storage/snippets';
import { readPipelines, updatePipelines } from './storage/pipelines';
import { readGroups, updateGroups } from './storage/groups';
import { laterOf, startCounting } from './storage/run-stats';
import { runUnattended } from './unattendedRun';
import { runScheduledPipeline } from './pipelineRunner';
import { runScheduledGroup } from './groupRunner';
import type { ScheduleConfig } from '@shared/types';

const SCHEDULE_CHECK_INTERVAL_MS = 30 * 1000;

/**
 * True when `expr` has a slot in the minute `date` falls into, at or before
 * `date`. Not croner's own `.match(date)`: that one also compares seconds,
 * and a 5-field expression means second 0 — while the tick below runs every
 * 30 s at whatever second the app happened to start, so it practically never
 * matched. `paused: true` stops the constructor from scheduling anything; a
 * malformed expression throws in the constructor, caught here to keep this
 * function's own "never throws" contract.
 */
export function cronMatches(expr: string, date: Date): boolean {
  try {
    const job = new Cron(expr, { paused: true });
    const minuteStart = new Date(date);
    minuteStart.setSeconds(0, 0);
    const slot = job.nextRun(new Date(minuteStart.getTime() - 1000)); // the first one strictly after the second before this minute
    job.stop();
    return slot !== null && slot.getTime() <= date.getTime();
  } catch (err) {
    console.error(`Invalid cron expression "${expr}":`, err);
    return false;
  }
}

export function isScheduleDue(schedule: ScheduleConfig | null, now: Date): boolean {
  if (!schedule || !schedule.enabled) return false;
  // laterOf() also drops an unreadable or future timestamp, which would
  // otherwise keep the schedule from ever being due.
  const lastRunAt = laterOf(schedule.lastRunAt, null, now);
  const last = lastRunAt ? new Date(lastRunAt) : null;
  if (schedule.type === 'interval') {
    const intervalMs = schedule.intervalMinutes * 60000;
    return !last || now.getTime() - last.getTime() >= intervalMs;
  }
  if (schedule.type === 'daily') {
    const [h, m] = schedule.dailyTime.split(':').map(Number);
    const scheduledToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
    if (now < scheduledToday) return false;
    // Already ran today's slot, or was only switched on after it.
    const handled = laterOf(lastRunAt, schedule.activeFrom, now);
    if (handled && new Date(handled) >= scheduledToday) return false;
    return true;
  }
  if (schedule.type === 'cron') {
    if (last && now.getTime() - last.getTime() < 55000) return false; // don't double-fire within the same minute
    return cronMatches(schedule.cronExpr, now);
  }
  return false;
}

type Kind = 'snippet' | 'pipeline' | 'group';
interface Schedulable {
  id: string;
  schedule: ScheduleConfig | null;
}

// What is running on a schedule right now: a run longer than its own
// interval (or than one tick) must not be started on top of itself.
const running = new Set<string>();
// Starts that could not be saved to disk (read-only file). Without this the
// saved `lastRunAt` would stay old and the job would start again every tick.
const unsavedStarts = new Map<string, string>();

/**
 * Starts every due item of one list and returns their runs, without waiting:
 * one slow job must neither hold up the others nor make them miss their
 * minute. The start is saved BEFORE running, so neither the next tick nor a
 * restart of the app sees the job as still due.
 */
function startDue<T extends Schedulable>(
  kind: Kind,
  items: T[],
  now: Date,
  update: (mutate: (items: T[]) => T[]) => void,
  run: (item: T) => Promise<unknown>
): Promise<void>[] {
  const keyOf = (id: string): string => `${kind}:${id}`;

  // A daily schedule nobody has timestamped yet (a hand-edited or older
  // file): it is new to us, so it counts from now, like one just switched on.
  const isNew = (s: ScheduleConfig | null): boolean => Boolean(s?.enabled && s.type === 'daily' && !s.lastRunAt && !s.activeFrom);
  if (items.some((item) => isNew(item.schedule))) {
    items = items.map((item) => (isNew(item.schedule) ? { ...item, schedule: startCounting(item.schedule!, now) } : item));
    const counted = new Map(items.map((item) => [item.id, item.schedule]));
    try {
      update((list) => list.map((item) => (isNew(item.schedule) ? { ...item, schedule: counted.get(item.id) ?? item.schedule } : item)));
    } catch (err) {
      console.error(`Could not save when a daily ${kind} schedule started:`, err);
    }
  }

  const due = items.filter((item) => {
    const key = keyOf(item.id);
    if (!item.schedule || running.has(key)) return false;
    return isScheduleDue({ ...item.schedule, lastRunAt: laterOf(item.schedule.lastRunAt, unsavedStarts.get(key), now) }, now);
  });
  if (due.length === 0) return [];

  const startedAt = now.toISOString();
  const dueIds = new Set(due.map((item) => item.id));
  dueIds.forEach((id) => unsavedStarts.set(keyOf(id), startedAt));
  try {
    update((list) => list.map((item) => (item.schedule && dueIds.has(item.id) ? { ...item, schedule: { ...item.schedule, lastRunAt: startedAt } } : item)));
    dueIds.forEach((id) => unsavedStarts.delete(keyOf(id)));
  } catch (err) {
    console.error(`Could not save the start of a scheduled ${kind}:`, err);
  }

  return due.map(async (item) => {
    const key = keyOf(item.id);
    running.add(key);
    try {
      await run(item);
    } catch (err) {
      console.error(`Scheduled ${kind} "${item.id}" failed:`, err);
    } finally {
      running.delete(key);
    }
  });
}

/** Starts everything that is due now. The returned promise settles when those runs have finished — the timer below doesn't wait for it. */
export async function tickScheduler(now = new Date()): Promise<void> {
  const lists: (() => Promise<void>[])[] = [
    () => startDue('snippet', readSnippets(), now, updateSnippets, (s) => runUnattended(s, 'scheduled', true, s.schedule?.paramValues)),
    () => startDue('pipeline', readPipelines(), now, updatePipelines, runScheduledPipeline),
    () => startDue('group', readGroups(), now, updateGroups, runScheduledGroup),
  ];
  const runs = lists.flatMap((start) => {
    try {
      return start();
    } catch (err) {
      // An unreadable file: nothing in it can be due until it opens again.
      console.error('Scheduler tick skipped a list:', err);
      return [];
    }
  });
  await Promise.all(runs);
}

export function startScheduler(): void {
  setInterval(() => void tickScheduler(), SCHEDULE_CHECK_INTERVAL_MS);
}
