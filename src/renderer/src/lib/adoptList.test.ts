import { describe, expect, it } from 'vitest';
import { adoptList } from './adoptList';

const item = (id: string, o = {}) => ({ id, name: id, runCount: 0, lastRunAt: null as string | null, schedule: null as { lastRunAt: string | null } | null, ...o });

describe('adoptList', () => {
  it('keeps the array and its objects, so references held elsewhere stay live', () => {
    const a = item('a');
    const list = [a, item('gone')];
    const same = list;
    adoptList(list, [item('new'), item('a', { name: 'renamed' })]);
    expect(list).toBe(same);
    expect(list.map((x) => x.id)).toEqual(['new', 'a']);
    expect(list[1]).toBe(a);
    expect(a.name).toBe('renamed');
  });
  it('never takes run statistics backwards', () => {
    const list = [item('a', { runCount: 5, lastRunAt: '2026-12-24T10:00:00Z', schedule: { lastRunAt: '2026-12-24T09:00:00Z' } })];
    adoptList(list, [item('a', { runCount: 4, lastRunAt: '2026-12-23T10:00:00Z', schedule: { lastRunAt: null } })]);
    expect(list[0]).toMatchObject({ runCount: 5, lastRunAt: '2026-12-24T10:00:00Z', schedule: { lastRunAt: '2026-12-24T09:00:00Z' } });
    adoptList(list, [item('a', { runCount: 6, lastRunAt: '2026-12-25T10:00:00Z', schedule: { lastRunAt: '2026-12-25T09:00:00Z' } })]);
    expect(list[0]).toMatchObject({ runCount: 6, lastRunAt: '2026-12-25T10:00:00Z', schedule: { lastRunAt: '2026-12-25T09:00:00Z' } });
  });
  it('lets a schedule be switched off', () => {
    const list = [item('a', { schedule: { lastRunAt: '2026-12-24T09:00:00Z' } })];
    adoptList(list, [item('a')]);
    expect(list[0].schedule).toBeNull();
  });
});
