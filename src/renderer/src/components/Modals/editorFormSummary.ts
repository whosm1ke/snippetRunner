// editorFormSummary.ts — what the snippet editor says about its own fields:
// the note in the heading of each section, which stands in for the fields of
// a folded one, and what would be lost by closing it unsaved.
import type { FieldPath } from 'react-hook-form';
import type { ScheduleConfig, Variable } from '@shared/types';
import { computeNextRun, scheduleDescription } from '../../lib/scheduleOverview';
import { buildSchedule, scheduleProblem, type ScheduleFields } from '../shared/scheduleForm';
import { formPlaceholders, type FormValues } from './editorForm';

/** The sections that start folded, with the fields each one holds. */
export const FOLDED_SECTIONS = {
  checks: ['expectExitCode', 'expectOutput', 'captures'],
  chain: ['runBeforeId', 'runAfterId'],
  schedule: ['intervalMinutes', 'dailyTime', 'cronExpr', 'paramValues'],
  extras: ['env', 'stdin', 'notes'],
} satisfies Record<string, FieldPath<FormValues>[]>;

export type FoldedSection = keyof typeof FOLDED_SECTIONS;

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** Where the values come from that the variables already have. */
function filledIn(names: string[], variables: Variable[]): string {
  const known = names.flatMap((name) => variables.find((v) => v.name === name) ?? []);
  if (known.length === 0) return '';
  const [first] = known;
  const shown = known.length > 1 || names.length > 1 ? known.map((v) => v.name).join(', ') : first.secret ? '' : first.value;
  return `. Filled in from your variable${known.length > 1 ? 's' : ''}${shown && `: ${shown}`}`;
}

export function commandNote(data: Parameters<typeof formPlaceholders>[0], variables: Variable[] = []): string {
  const placeholders = formPlaceholders(data);
  const names = placeholders.join(', ') + filledIn(placeholders, variables);
  if (data.multiStep) {
    const steps = data.steps.filter((s) => s.value.trim()).length;
    return `${steps > 0 ? count(steps, 'step') : 'Steps'}, run in this order${names && `. Asks before each run: ${names}`}`;
  }
  return names ? `Asks before each run: ${names}` : 'Write {{name}} for a value you want to be asked for';
}

export function checksNote({ expectExitCode, expectOutput, captures }: Pick<FormValues, 'expectExitCode' | 'expectOutput' | 'captures'>): string | null {
  const saved = captures.map((c) => c.variable.trim()).filter(Boolean);
  const parts = [expectExitCode.trim() && `exit code ${expectExitCode.trim()}`, expectOutput.trim() && `contains “${expectOutput.trim()}”`, saved.length > 0 && `saves ${saved.join(', ')}`].filter(Boolean);
  return parts.length > 0 ? sentence(parts.join(' · ')) : null;
}

export function chainNote(before: string | undefined, after: string | undefined): string | null {
  return [before && `First: ${before}`, after && `Next: ${after}`].filter(Boolean).join(' · ') || null;
}

export function extrasNote({ env, stdinEnabled, stdin, notes, multiStep }: Pick<FormValues, 'env' | 'stdinEnabled' | 'stdin' | 'notes' | 'multiStep'>): string | null {
  const variables = env.filter((e) => e.key.trim()).length;
  const parts = [variables > 0 && count(variables, 'variable'), stdinEnabled && stdin && !multiStep && 'input', notes.trim() && 'notes'].filter(Boolean);
  return parts.length > 0 ? sentence(parts.join(' · ')) : null;
}

function dayAndTime(date: Date, now: Date): string {
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(date) - day(now)) / 86_400_000);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  return `on ${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })} at ${time}`;
}

/** The schedule in the heading: what it is while the section is folded, when it comes up next while it is being edited. Null when it's off. */
export function scheduleNote(fields: ScheduleFields, saved: ScheduleConfig | null, folded: boolean, now = new Date()): string | null {
  if (!fields.scheduleEnabled) return null;
  if (scheduleProblem(fields)) return '';
  const schedule = buildSchedule(fields, saved, null)!;
  if (folded) return sentence(scheduleDescription(schedule));
  // Saving a daily schedule that is new or was moved counts a time that has
  // passed today as done (main/storage/run-stats.ts).
  const same = saved?.enabled && saved.type === schedule.type && saved.dailyTime === schedule.dailyTime;
  const next = computeNextRun(schedule.type === 'daily' && !same ? { ...schedule, lastRunAt: now.toISOString() } : schedule, now);
  if (!next) return '';
  if (schedule.type === 'interval' && !schedule.lastRunAt) return `First run within a minute after saving, then ${scheduleDescription(schedule)}`;
  return next.getTime() - now.getTime() < 60_000 ? 'Next run within a minute' : `Next run ${dayAndTime(next, now)}`;
}

const PARTS: [string, FieldPath<FormValues>[]][] = [
  ['the name', ['name']],
  ['the icon', ['icon']],
  ['the tag', ['tag']],
  ['the command', ['command']],
  ['the steps', ['multiStep', 'steps', 'stopOnStepError']],
  ['the folder it runs in', ['cwd']],
  ['the shell', ['shell']],
  ['the server', ['sshHost', 'sshPort', 'sshUsername', 'sshIdentityFile']],
  ['how it runs', ['background', 'autoRestart', 'elevated']],
  ['the checks', ['expectExitCode', 'expectOutput']],
  ['the saved values', ['captures']],
  ['what runs before and after it', ['runBeforeId', 'runAfterId']],
  ['the schedule', ['scheduleEnabled', 'scheduleType', 'intervalMinutes', 'dailyTime', 'cronExpr', 'paramValues']],
  ['the environment variables', ['env']],
  ['the input', ['stdinEnabled', 'stdin']],
  ['the notes', ['notes']],
];

/** For the question before a form is closed: what has been changed in it. */
export function unsavedText(before: FormValues, now: FormValues): string {
  const pick = (data: FormValues, fields: FieldPath<FormValues>[]) => JSON.stringify(fields.map((f) => data[f as keyof FormValues]));
  const changed = PARTS.filter(([, fields]) => pick(before, fields) !== pick(now, fields)).map(([name]) => name);
  if (changed.length === 1) return `You changed ${changed[0]}. The change is not saved yet.`;
  const named = changed.length > 4 ? [...changed.slice(0, 3), `${changed.length - 3} more things`] : changed;
  return `You changed ${named.slice(0, -1).join(', ')} and ${named.at(-1)}. They are not saved yet.`;
}
