import { describe, it, expect } from 'vitest';
import type { ScheduleConfig } from '@shared/types';
import { DEFAULT_SCHEDULE_FIELDS, buildSchedule, scheduleFieldsFrom, scheduleProblem, type ScheduleFields } from './scheduleForm';

const on = (over: Partial<ScheduleFields>): ScheduleFields => ({ ...DEFAULT_SCHEDULE_FIELDS, scheduleEnabled: true, ...over });
const daily: ScheduleConfig = { enabled: true, type: 'daily', intervalMinutes: 60, dailyTime: '14:30', cronExpr: '*/15 * * * *', lastRunAt: '2026-01-01T00:00:00.000Z', paramValues: { a: '1' } };

describe('scheduleProblem', () => {
  it.each(['0', '-5', '1.5', ''])('refuses an interval of "%s" minutes', (intervalMinutes) => {
    expect(scheduleProblem(on({ intervalMinutes }))?.field).toBe('intervalMinutes');
  });

  it.each(['', 'not a cron', '60 * * * *', '* * * *', '0 0 30 2 *', '*'.repeat(101)])('refuses cron "%s"', (cronExpr) => {
    expect(scheduleProblem(on({ scheduleType: 'cron', cronExpr }))?.field).toBe('cronExpr');
  });

  it.each(['*/15 * * * *', '0 9 * * 1-5', '0 9 * * MON-FRI', ' 0 0 29 2 * '])('accepts cron "%s"', (cronExpr) => {
    expect(scheduleProblem(on({ scheduleType: 'cron', cronExpr }))).toBeNull();
  });

  it('refuses an empty time, and looks only at the chosen type', () => {
    expect(scheduleProblem(on({ scheduleType: 'daily', dailyTime: '' }))?.field).toBe('dailyTime');
    expect(scheduleProblem(on({ scheduleType: 'daily', cronExpr: 'nonsense', intervalMinutes: '' }))).toBeNull();
  });
});

describe('buildSchedule', () => {
  it('keeps the settings of a schedule that is switched off', () => {
    const off = buildSchedule({ ...scheduleFieldsFrom(daily), scheduleEnabled: false }, daily, daily.paramValues);
    expect(off).toEqual({ ...daily, enabled: false });
    expect(scheduleFieldsFrom(off)).toMatchObject({ scheduleEnabled: false, scheduleType: 'daily', dailyTime: '14:30' });
  });

  it('saves nothing for a snippet that never had a schedule', () => {
    expect(buildSchedule(DEFAULT_SCHEDULE_FIELDS, null, null)).toBeNull();
  });

  it('keeps one that was set up and switched off before the first save', () => {
    expect(buildSchedule({ ...DEFAULT_SCHEDULE_FIELDS, scheduleType: 'daily', dailyTime: '07:00' }, null, null)).toMatchObject({ enabled: false, type: 'daily', dailyTime: '07:00' });
  });

  it('replaces only half-typed values of the types that are not chosen', () => {
    expect(buildSchedule(on({ scheduleType: 'daily', dailyTime: '07:00', intervalMinutes: '', cronExpr: 'x' }), null, null)).toMatchObject({ dailyTime: '07:00', intervalMinutes: 60, cronExpr: '*/15 * * * *' });
  });
});
