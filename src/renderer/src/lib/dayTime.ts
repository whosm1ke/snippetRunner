// dayTime.ts — a moment the way people say it, relative to today. Every
// function takes `now` so it can be tested, and none of them throws on a
// broken date: history.json can be edited by hand.
import { differenceInCalendarDays, differenceInMinutes, format, isValid } from 'date-fns';

/** 09:05 */
export function clock(date: Date): string {
  return isValid(date) ? format(date, 'HH:mm') : '';
}

/** A heading over what happened on one day: Today, Yesterday, Monday, 21 December. */
export function dayHeading(date: Date, now = new Date()): string {
  if (!isValid(date)) return 'Unknown date';
  const daysAgo = differenceInCalendarDays(now, date);
  if (daysAgo === 0) return 'Today';
  if (daysAgo === 1) return 'Yesterday';
  return format(date, date.getFullYear() === now.getFullYear() ? 'EEEE, d MMMM' : 'd MMMM yyyy');
}

/** The same for the middle of a sentence: "failed yesterday at 23:00". */
export function pastMoment(date: Date, now = new Date()): string {
  if (!isValid(date)) return '';
  const daysAgo = differenceInCalendarDays(now, date);
  const day = daysAgo === 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `on ${format(date, 'd MMMM')}`;
  return `${day} at ${clock(date)}`;
}

/** When something comes up next, short enough for a column: in 4 min, today 23:00, Mon 09:00. */
export function nextMoment(date: Date, now = new Date()): string {
  const minutes = differenceInMinutes(date, now);
  if (minutes < 1) return 'any moment';
  if (minutes < 60) return `in ${minutes} min`;
  const days = differenceInCalendarDays(date, now);
  if (days === 0) return `today ${clock(date)}`;
  if (days === 1) return `tomorrow ${clock(date)}`;
  if (days < 7) return format(date, 'EEE HH:mm');
  return format(date, date.getFullYear() === now.getFullYear() ? 'd MMM HH:mm' : 'd MMM yyyy');
}
