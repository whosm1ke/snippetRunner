import { describe, expect, it } from 'vitest';
import type { ScheduleConfig } from '@shared/types';
import { computeNextRun, scheduledRows } from './scheduleOverview';

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);
const daily = (o: object = {}) => ({ enabled: true, type: 'daily', intervalMinutes: 60, dailyTime: '09:00', cronExpr: '', lastRunAt: null, paramValues: null, ...o }) as ScheduleConfig;

describe('computeNextRun for a daily schedule', () => {
  it('is today before the time', () => {
    expect(computeNextRun(daily(), at(24, 8))).toEqual(at(24, 9));
  });
  it('is tomorrow once it ran today', () => {
    expect(computeNextRun(daily({ lastRunAt: at(24, 9, 1).toISOString() }), at(24, 15))).toEqual(at(25, 9));
  });
  it('is now when today was missed, because the scheduler catches up', () => {
    expect(computeNextRun(daily({ lastRunAt: at(23, 9, 1).toISOString() }), at(24, 15))).toEqual(at(24, 15));
  });
  it('is tomorrow when it was switched on after the time', () => {
    // Main stores today's slot as the last run in that case.
    expect(computeNextRun(daily({ lastRunAt: at(24, 9).toISOString() }), at(24, 15))).toEqual(at(25, 9));
  });
});

describe('scheduledRows', () => {
  const now = at(24, 21, 30);
  const item = (id: string, schedule: ScheduleConfig | null) => ({ id, schedule });
  const cron = (cronExpr: string) => daily({ type: 'cron', cronExpr });

  it('puts what comes first on top, and what never comes at the bottom', () => {
    const rows = scheduledRows(
      [item('bad', cron('every day')), item('february', cron('0 0 30 2 *')), item('tomorrow', daily({ lastRunAt: at(24, 9).toISOString() })), item('soon', daily({ type: 'interval', intervalMinutes: 15, lastRunAt: at(24, 21, 19).toISOString() })), item('off', daily({ enabled: false })), item('none', null)],
      now,
    );
    expect(rows.map((r) => r.item.id)).toEqual(['soon', 'tomorrow', 'bad', 'february']);
    expect(rows[0]).toMatchObject({ nextRun: at(24, 21, 34), description: 'every 15 minutes' });
    expect(rows[2]).toMatchObject({ nextRun: null, description: 'the cron expression “every day” is not valid' });
  });
});
