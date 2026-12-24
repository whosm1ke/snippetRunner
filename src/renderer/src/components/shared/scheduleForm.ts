// scheduleForm.ts — the "run on a schedule" fields as a form edits them
// (numbers stay strings while they're typed), shared by the snippet editor
// and the group editor: what's wrong with them, and the way from a saved
// ScheduleConfig and back.
import { Cron } from 'croner';
import { tooLongMessage } from './tooLong';
import type { ParamValues, ScheduleConfig, ScheduleType } from '@shared/types';

export interface ScheduleFields {
  scheduleEnabled: boolean;
  scheduleType: ScheduleType;
  intervalMinutes: string;
  dailyTime: string;
  cronExpr: string;
}

export const DEFAULT_SCHEDULE_FIELDS: ScheduleFields = {
  scheduleEnabled: false,
  scheduleType: 'interval',
  intervalMinutes: '60',
  dailyTime: '09:00',
  cronExpr: '*/15 * * * *',
};

const MAX_CRON_LENGTH = 100; // ScheduleSchema cuts anything longer

export function scheduleFieldsFrom(schedule: ScheduleConfig | null | undefined): ScheduleFields {
  if (!schedule) return { ...DEFAULT_SCHEDULE_FIELDS };
  return {
    scheduleEnabled: schedule.enabled,
    scheduleType: schedule.type,
    intervalMinutes: String(schedule.intervalMinutes),
    dailyTime: schedule.dailyTime,
    cronExpr: schedule.cronExpr,
  };
}

function cronProblem(expr: string): string | null {
  if (!expr) return 'Enter a cron expression, e.g. 0 9 * * 1-5 for 9:00 on weekdays';
  const tooLong = tooLongMessage(expr, MAX_CRON_LENGTH);
  if (tooLong) return tooLong;
  try {
    // Paused: only parsed, never scheduled.
    const next = new Cron(expr, { paused: true }).nextRun();
    return next ? null : 'This cron expression never comes up — check the day and month';
  } catch {
    return 'This is not a valid cron expression. Use 5 fields: minute hour day-of-month month day-of-week, e.g. 0 9 * * 1-5';
  }
}

/** What stops this schedule from being saved, and on which field — only the chosen type is checked. */
export function scheduleProblem(fields: ScheduleFields): { field: 'intervalMinutes' | 'dailyTime' | 'cronExpr'; message: string } | null {
  if (fields.scheduleType === 'interval') {
    const minutes = Number(fields.intervalMinutes);
    const ok = fields.intervalMinutes.trim() !== '' && Number.isInteger(minutes) && minutes >= 1;
    return ok ? null : { field: 'intervalMinutes', message: 'Enter a whole number of minutes, 1 or more' };
  }
  if (fields.scheduleType === 'daily') {
    return /^\d{2}:\d{2}$/.test(fields.dailyTime) ? null : { field: 'dailyTime', message: 'Enter a time, e.g. 09:00' };
  }
  const message = cronProblem(fields.cronExpr.trim());
  return message ? { field: 'cronExpr', message } : null;
}

/**
 * The schedule to save. One that's switched off keeps its settings
 * (`enabled: false`), so switching it on again later doesn't start from
 * scratch — unless nothing was ever set, then there's nothing to keep.
 */
export function buildSchedule(fields: ScheduleFields, existing: ScheduleConfig | null, paramValues: ParamValues): ScheduleConfig | null {
  const { scheduleEnabled, scheduleType, ...values } = fields;
  const { scheduleEnabled: _off, scheduleType: defaultType, ...defaults } = DEFAULT_SCHEDULE_FIELDS;
  const untouched = scheduleType === defaultType && (Object.keys(defaults) as (keyof typeof defaults)[]).every((k) => values[k] === defaults[k]);
  if (!scheduleEnabled && !existing && untouched) return null;
  // The two types that aren't chosen may hold anything half-typed; those fall back.
  const minutes = Math.round(Number(fields.intervalMinutes));
  return {
    ...existing, // anything else main keeps in there goes back as it came
    enabled: scheduleEnabled,
    type: scheduleType,
    intervalMinutes: minutes >= 1 ? minutes : Number(defaults.intervalMinutes),
    dailyTime: /^\d{2}:\d{2}$/.test(fields.dailyTime) ? fields.dailyTime : defaults.dailyTime,
    cronExpr: cronProblem(fields.cronExpr.trim()) ? defaults.cronExpr : fields.cronExpr.trim(),
    lastRunAt: existing?.lastRunAt ?? null,
    paramValues,
  };
}
