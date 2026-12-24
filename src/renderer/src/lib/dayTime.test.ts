import { describe, expect, it } from 'vitest';
import { clock, dayHeading, nextMoment, pastMoment } from './dayTime';

const at = (month: number, day: number, h: number, m = 0, year = 2026) => new Date(year, month - 1, day, h, m);
const now = at(12, 24, 21, 30); // a Thursday

describe('dayHeading', () => {
  it.each([
    [at(12, 24, 0, 1), 'Today'],
    [at(12, 23, 23, 59), 'Yesterday'],
    [at(12, 21, 9), 'Monday, 21 December'],
    [at(12, 31, 9, 0, 2025), '31 December 2025'],
    [new Date('not a date'), 'Unknown date'],
  ])('%s is %s', (date, heading) => expect(dayHeading(date, now)).toBe(heading));
});

describe('pastMoment', () => {
  it.each([
    [at(12, 24, 9, 5), 'today at 09:05'],
    [at(12, 23, 23), 'yesterday at 23:00'],
    [at(12, 3, 7, 40), 'on 3 December at 07:40'],
    [new Date(''), ''],
  ])('%s is %s', (date, text) => expect(pastMoment(date, now)).toBe(text));
});

describe('nextMoment', () => {
  it.each([
    [now, 'any moment'],
    [at(12, 24, 21, 34), 'in 4 min'],
    [at(12, 24, 23), 'today 23:00'],
    [at(12, 25, 0, 10), 'tomorrow 00:10'],
    [at(12, 28, 9), 'Mon 09:00'],
    [at(12, 31, 9), '31 Dec 09:00'],
    [at(2, 29, 9, 0, 2028), '29 Feb 2028'],
  ])('%s is %s', (date, text) => expect(nextMoment(date, now)).toBe(text));
  it('counts minutes across midnight', () => expect(nextMoment(at(12, 25, 0, 5), at(12, 24, 23, 50))).toBe('in 15 min'));
});

it('a broken date has no time', () => expect(clock(new Date('x'))).toBe(''));
