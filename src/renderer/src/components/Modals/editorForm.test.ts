import { describe, it, expect } from 'vitest';
import type { Snippet } from '@shared/types';
import { SnippetSchema } from '@shared/types';
import { FormSchema, LIMITS, emptyForm, formFromSnippet, ownChainLoop, snippetFieldsFrom, type FormValues } from './editorForm';

const form = (over: Partial<FormValues> = {}): FormValues => ({ ...emptyForm(), name: 'n', command: 'c', ...over });

/** path -> message of everything FormSchema refuses. */
function problems(over: Partial<FormValues>): Record<string, string> {
  const result = FormSchema.safeParse(form(over));
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

const saved = (over: Partial<FormValues>, existing: Snippet | null = null): Snippet => SnippetSchema.parse({ id: 'x', ...snippetFieldsFrom(form(over), existing) });

describe('limits', () => {
  const of = (length: number) => 'x'.repeat(length);
  // Every text field: a value at the limit is stored whole, one more character is refused by the form.
  const fields: [path: string, limit: number, make: (value: string) => Partial<FormValues>, stored: (s: Snippet) => string | null | undefined][] = [
    ['name', LIMITS.name, (name) => ({ name }), (s) => s.name],
    ['tag', LIMITS.tag, (tag) => ({ tag }), (s) => s.tag],
    ['cwd', LIMITS.cwd, (cwd) => ({ cwd }), (s) => s.cwd],
    ['notes', LIMITS.notes, (notes) => ({ notes }), (s) => s.notes],
    ['command', LIMITS.command, (command) => ({ command }), (s) => s.command],
    ['stdin', LIMITS.stdin, (stdin) => ({ stdinEnabled: true, stdin }), (s) => s.stdin],
    ['steps.0.value', LIMITS.step, (value) => ({ multiStep: true, steps: [{ value }] }), (s) => s.steps?.[0]],
    ['env.0.key', LIMITS.envKey, (key) => ({ env: [{ key, value: '1' }] }), (s) => s.env?.[0].key],
    ['env.0.value', LIMITS.envValue, (value) => ({ env: [{ key: 'K', value }] }), (s) => s.env?.[0].value],
    ['captures.0.variable', LIMITS.captureVariable, (variable) => ({ captures: [{ variable, pattern: 'x' }] }), (s) => s.captures?.[0].variable],
    ['captures.0.pattern', LIMITS.capturePattern, (pattern) => ({ captures: [{ variable: 'v', pattern }] }), (s) => s.captures?.[0].pattern],
    ['sshHost', LIMITS.sshHost, (sshHost) => ({ shell: 'ssh', sshHost }), (s) => s.ssh?.host],
    ['sshUsername', LIMITS.sshUsername, (sshUsername) => ({ shell: 'ssh', sshHost: 'h', sshUsername }), (s) => s.ssh?.username],
    ['sshIdentityFile', LIMITS.sshIdentityFile, (sshIdentityFile) => ({ shell: 'ssh', sshHost: 'h', sshIdentityFile }), (s) => s.ssh?.identityFile],
    ['expectOutput', LIMITS.expectOutput, (expectOutput) => ({ expectOutput }), (s) => s.expect?.outputContains],
    ['paramValues.a', LIMITS.paramValue, (a) => ({ command: '{{a}}', scheduleEnabled: true, paramValues: { a } }), (s) => s.schedule?.paramValues?.a],
  ];

  it.each(fields)('%s: %i characters are stored whole, one more is refused', (path, limit, make, stored) => {
    expect(problems(make(of(limit)))).toEqual({});
    expect(stored(saved(make(of(limit))))).toBe(of(limit));
    expect(Object.keys(problems(make(of(limit + 1))))).toEqual([path]);
    expect(stored(saved(make(of(limit + 1))))).not.toBe(of(limit + 1)); // the storage limit really is there
  });

  it('says how long the text is and how long it may be', () => {
    expect(problems({ command: of(6001) }).command).toBe('Too long: 6001 characters, the limit is 5000');
  });

  it.each([
    ['steps', LIMITS.steps, (n: number): Partial<FormValues> => ({ multiStep: true, steps: Array.from({ length: n }, () => ({ value: 's' })) }), (s: Snippet) => s.steps],
    ['env', LIMITS.env, (n: number): Partial<FormValues> => ({ env: Array.from({ length: n }, (_, i) => ({ key: `K${i}`, value: '1' })) }), (s: Snippet) => s.env],
    ['captures', LIMITS.captures, (n: number): Partial<FormValues> => ({ captures: Array.from({ length: n }, (_, i) => ({ variable: `v${i}`, pattern: 'x' })) }), (s: Snippet) => s.captures],
  ])('%s: refuses more rows than are stored', (path, limit, make, stored) => {
    expect(problems(make(limit))).toEqual({});
    expect(stored(saved(make(limit)))).toHaveLength(limit);
    expect(problems(make(limit + 1))[path]).toMatch(`the limit is ${limit}`);
    expect(stored(saved(make(limit + 1)))).toHaveLength(limit);
  });
});

describe('what the form refuses', () => {
  it('refuses an icon that would not be stored as typed', () => {
    expect(problems({ icon: '\u{1F9D1}\u200D\u{1F4BB}' })).toEqual({});
    expect(problems({ icon: 'too many letters' }).icon).toMatch(/one emoji/);
  });

  it('needs a host for SSH, but only for SSH', () => {
    expect(problems({ shell: 'ssh', sshUsername: 'me' }).sshHost).toMatch(/server name/);
    expect(problems({ shell: 'cmd', sshHost: '' })).toEqual({});
  });

  it.each(['0', '-5', '99999', '22.5', ''])('refuses port "%s" instead of saving another one', (sshPort) => {
    expect(problems({ shell: 'ssh', sshHost: 'h', sshPort }).sshPort).toMatch(/1 to 65535/);
  });

  it('refuses a regular expression that cannot work', () => {
    expect(problems({ captures: [{ variable: 'v', pattern: '(' }] })['captures.0.pattern']).toMatch(/Not a valid regular expression: Unterminated group/);
  });

  it('refuses half-filled rows, which used to vanish, and ignores empty ones', () => {
    expect(Object.keys(problems({ env: [{ key: '', value: 'x' }] }))).toEqual(['env.0.key']);
    expect(Object.keys(problems({ captures: [{ variable: 'v', pattern: '' }] }))).toEqual(['captures.0.pattern']);
    expect(Object.keys(problems({ captures: [{ variable: '', pattern: 'x' }] }))).toEqual(['captures.0.variable']);
    expect(problems({ env: [{ key: '', value: '' }], captures: [{ variable: '', pattern: '' }] })).toEqual({});
  });

  it('checks a schedule only while it is on', () => {
    expect(Object.keys(problems({ scheduleEnabled: true, intervalMinutes: '0' }))).toEqual(['intervalMinutes']);
    expect(problems({ scheduleEnabled: false, intervalMinutes: '0' })).toEqual({});
  });
});

describe('formFromSnippet -> snippetFieldsFrom', () => {
  it('gives back every field of a snippet that uses them all', () => {
    const snippet = SnippetSchema.parse({
      id: 'a', name: 'n', tag: 't', command: 'ping {{h}}', pinned: true, runCount: 3, lastRunAt: '2026-01-01T00:00:00.000Z', cwd: 'C:\\x', shell: 'ssh',
      stdin: 'in', icon: '⚡', notes: 'note', env: [{ key: 'K', value: ' v ' }], expect: { exitCode: 0, outputContains: 'ok' }, runAfterThis: 'b', runBefore: 'c',
      stopOnStepError: true, background: true, autoRestart: true, captures: [{ variable: 'v', pattern: '(x)' }], ssh: { host: 'h', port: 2222, username: 'u', identityFile: 'k' },
      schedule: { enabled: true, type: 'cron', cronExpr: '0 9 * * 1-5', dailyTime: '10:30', intervalMinutes: 5, lastRunAt: '2026-01-02T00:00:00.000Z', paramValues: { h: 'x' } },
    });
    const others = [{ id: 'b' }, { id: 'c' }] as Snippet[];
    expect(SnippetSchema.parse({ ...snippet, ...snippetFieldsFrom(formFromSnippet(snippet, others), snippet) })).toEqual(snippet);
  });
});

describe('fixed values of a schedule', () => {
  it('are kept for every placeholder a run fills in, and dropped for the rest', () => {
    const fields = snippetFieldsFrom(form({ command: '{{a}}', env: [{ key: 'T', value: '{{b}}' }], cwd: '{{c}}', scheduleEnabled: true, paramValues: { a: '1', b: '2', c: '3', gone: '4', } }), null);
    expect(fields.schedule?.paramValues).toEqual({ a: '1', b: '2', c: '3' });
  });
});

describe('ownChainLoop', () => {
  const link = (id: string, runBefore: string | null = null, runAfterThis: string | null = null) => ({ id, runBefore, runAfterThis });

  it('finds the loop of one snippet picked both before and after', () => {
    expect(ownChainLoop([link('a'), link('new', 'a', 'a')], 'new')).toEqual(['new', 'a', 'new']);
  });

  it('finds a loop through other snippets', () => {
    expect(ownChainLoop([link('a', null, 'b'), link('b', null, 'c'), link('c', null, 'a')], 'c')).toEqual(['c', 'a', 'b', 'c']);
    expect(ownChainLoop([link('a', 'b'), link('b', 'a')], 'b')).not.toBeNull();
  });

  it('accepts a plain chain and links to deleted snippets', () => {
    expect(ownChainLoop([link('a', null, 'b'), link('b', null, 'c'), link('c')], 'a')).toBeNull();
    expect(ownChainLoop([link('a', 'gone', 'gone')], 'a')).toBeNull();
  });

  it('does not blame a snippet for a loop its own links have no part in', () => {
    const loop = [link('a'), link('new', 'a', 'a')];
    expect(ownChainLoop([...loop, link('other', null, 'a')], 'other')).toBeNull();
    expect(ownChainLoop(loop, 'a')).toBeNull(); // nothing in its form could fix it
  });
});
