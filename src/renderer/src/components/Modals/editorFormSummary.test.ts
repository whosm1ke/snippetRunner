import { describe, expect, it } from 'vitest';
import type { ScheduleConfig } from '@shared/types';
import { emptyForm, type FormValues } from './editorForm';
import { FOLDED_SECTIONS, chainNote, checksNote, commandNote, extrasNote, scheduleNote, unsavedText } from './editorFormSummary';

const form = (over: Partial<FormValues> = {}): FormValues => ({ ...emptyForm(), name: 'n', ...over });

describe('the note of a section', () => {
  it('says which values a run will ask for, or how to get asked', () => {
    expect(commandNote(form({ command: 'ping {{host}} -n {{count}}' }))).toBe('Asks before each run: host, count');
    expect(commandNote(form({ command: 'dir', cwd: 'C:\\{{project}}' }))).toBe('Asks before each run: project');
    expect(commandNote(form({ command: 'dir' }))).toBe('Write {{name}} for a value you want to be asked for');
  });

  it('says which of them a variable already has a value for', () => {
    const variable = (name: string, value: string, secret = false) => ({ id: name, name, value, secret, computed: null });
    const one = form({ command: 'echo {{myname}}' });
    expect(commandNote(one, [variable('myname', 'Oleh')])).toBe('Asks before each run: myname. Filled in from your variable: Oleh');
    expect(commandNote(one, [variable('myname', 'hunter2', true)])).toBe('Asks before each run: myname. Filled in from your variable');
    expect(commandNote(one, [variable('other', 'x')])).toBe('Asks before each run: myname');
    const two = form({ command: 'ping {{host}} {{count}}' });
    expect(commandNote(two, [variable('host', 'x')])).toBe('Asks before each run: host, count. Filled in from your variable: host');
    expect(commandNote(two, [variable('host', 'x'), variable('count', '4')])).toBe('Asks before each run: host, count. Filled in from your variables: host, count');
  });

  it('counts the steps that are filled in', () => {
    const steps = (...values: string[]) => form({ multiStep: true, steps: values.map((value) => ({ value })) });
    expect(commandNote(steps('a', ' ', 'b'))).toBe('2 steps, run in this order');
    expect(commandNote(steps('ping {{host}}'))).toBe('1 step, run in this order. Asks before each run: host');
    expect(commandNote(steps('', ''))).toBe('Steps, run in this order');
  });

  it('names what is set in a folded section', () => {
    expect(checksNote(form())).toBeNull();
    expect(checksNote(form({ expectExitCode: '0' }))).toBe('Exit code 0');
    expect(checksNote(form({ expectOutput: 'OK', captures: [{ variable: 'id', pattern: 'x' }, { variable: '', pattern: '' }] }))).toBe('Contains “OK” · saves id');
    expect(chainNote(undefined, undefined)).toBeNull();
    expect(chainNote('Build', 'Smoke test')).toBe('First: Build · Next: Smoke test');
    expect(extrasNote(form())).toBeNull();
    expect(extrasNote(form({ env: [{ key: 'A', value: '1' }, { key: '', value: '' }], stdinEnabled: true, stdin: 'yes', notes: 'n' }))).toBe('1 variable · input · notes');
    expect(extrasNote(form({ stdinEnabled: true, stdin: 'yes', multiStep: true }))).toBeNull(); // a sequence gets no input
  });
});

describe('the note of the schedule', () => {
  const now = new Date(2026, 11, 24, 15, 0);
  const at = (hour: number, minute = 0) => new Date(2026, 11, 24, hour, minute).toISOString();
  const daily = (dailyTime: string) => form({ scheduleEnabled: true, scheduleType: 'daily', dailyTime });
  const saved = (over: Partial<ScheduleConfig> = {}): ScheduleConfig => ({ enabled: true, type: 'daily', dailyTime: '09:00', intervalMinutes: 60, cronExpr: '*/15 * * * *', lastRunAt: at(9), paramValues: null, ...over });

  it('is what it is while folded, and the next run while open', () => {
    expect(scheduleNote(form(), null, true, now)).toBeNull();
    expect(scheduleNote(daily('23:00'), null, true, now)).toBe('Daily at 23:00');
    expect(scheduleNote(daily('23:00'), null, false, now)).toBe('Next run today at 23:00');
    expect(scheduleNote(daily('09:00'), saved(), false, now)).toBe('Next run tomorrow at 09:00');
  });

  it('knows that a schedule switched on after today’s time waits for tomorrow, and that a missed one is caught up', () => {
    expect(scheduleNote(daily('09:00'), null, false, now)).toBe('Next run tomorrow at 09:00');
    expect(scheduleNote(daily('10:00'), saved(), false, now)).toBe('Next run tomorrow at 10:00');
    expect(scheduleNote(daily('09:00'), saved({ lastRunAt: new Date(2026, 11, 23, 9).toISOString() }), false, now)).toBe('Next run within a minute');
  });

  it('counts an interval from the last run', () => {
    const every = form({ scheduleEnabled: true, intervalMinutes: '30' });
    expect(scheduleNote(every, saved({ type: 'interval', intervalMinutes: 30, lastRunAt: at(14, 50) }), false, now)).toBe('Next run today at 15:20');
    expect(scheduleNote(every, null, false, now)).toBe('First run within a minute after saving, then every 30 minutes');
    expect(scheduleNote(every, null, true, now)).toBe('Every 30 minutes');
  });

  it('says nothing about a schedule that can’t be saved', () => {
    expect(scheduleNote(form({ scheduleEnabled: true, intervalMinutes: '' }), null, false, now)).toBe('');
  });
});

describe('what would be lost', () => {
  it('names one, two or three things, and counts the rest', () => {
    expect(unsavedText(form(), form({ name: 'x' }))).toBe('You changed the name. The change is not saved yet.');
    expect(unsavedText(form(), form({ name: 'x', command: 'y' }))).toBe('You changed the name and the command. They are not saved yet.');
    expect(unsavedText(form(), form({ name: 'x', command: 'y', tag: 't', notes: 'n', expectExitCode: '0' }))).toBe('You changed the name, the tag, the command and 2 more things. They are not saved yet.');
  });

  it('knows every field of the form', () => {
    const changed: FormValues = {
      icon: 'i', name: 'x', tag: 't', cwd: 'c', shell: 'cmd', elevated: true, notes: 'n', multiStep: true, steps: [], stopOnStepError: true, command: 'y',
      background: true, autoRestart: true, stdinEnabled: true, stdin: 's', env: [{ key: 'A', value: '' }], captures: [{ variable: 'v', pattern: 'p' }],
      sshHost: 'h', sshPort: '1', sshUsername: 'u', sshIdentityFile: 'f', expectExitCode: '1', expectOutput: 'o', runAfterId: 'a', runBeforeId: 'b',
      scheduleEnabled: true, scheduleType: 'cron', intervalMinutes: '1', dailyTime: '01:00', cronExpr: '* * * * *', paramValues: { a: '1' },
    };
    for (const field of Object.keys(changed) as (keyof FormValues)[]) expect(unsavedText(form(), form({ [field]: changed[field] })), field).toMatch(/^You changed (the|how|what) .+\. The change is/);
  });

  it('every section that folds holds fields the form has', () => {
    expect(Object.keys(emptyForm())).toEqual(expect.arrayContaining(Object.values(FOLDED_SECTIONS).flat()));
  });
});
