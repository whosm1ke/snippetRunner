// editorForm.ts — the snippet editor's data, without its UI: the shape
// EditorModal.tsx's fields edit, what makes that shape valid, and the way
// from a saved Snippet to the form and back.
//
// The form shape is deliberately not the persisted one: numeric fields stay
// strings while they're typed (`expectExitCode`, `intervalMinutes`), and
// `steps` rows wrap a bare string in `{ value }` because react-hook-form's
// useFieldArray needs objects to carry its per-row key.
import { z } from 'zod';
import type { Snippet } from '@shared/types';
import { SnippetSchema, VALID_SHELLS, VALID_SCHEDULE_TYPES } from '@shared/types';
import { snippetPlaceholders } from '@shared/placeholders';
import { SNIPPET_LIMITS } from '@shared/snippetLimits';
import { tooLongMessage } from '../shared/tooLong';
import { DEFAULT_SCHEDULE_FIELDS, buildSchedule, scheduleFieldsFrom, scheduleProblem } from '../shared/scheduleForm';

/**
 * The longest value of each field that is stored whole. SnippetSchema
 * (@shared/types/snippet.ts) cuts anything longer without a word — right for
 * a hand-edited file, wrong for a script someone just pasted, which would
 * then run cut in half. editorForm.test.ts fails if the two ever disagree.
 */
export const LIMITS = {
  ...SNIPPET_LIMITS,
  name: 200,
  tag: 50,
  step: SNIPPET_LIMITS.command,
  captureVariable: 100,
  sshHost: 255,
  sshUsername: 100,
  sshIdentityFile: 1000,
  expectOutput: 500,
  paramValues: 20,
} as const;

function tooManyMessage(count: number, limit: number, what: string): string | null {
  return count > limit ? `Too many: ${count} ${what}, the limit is ${limit}` : null;
}

function regexProblem(pattern: string): string | null {
  try {
    new RegExp(pattern);
    return null;
  } catch (err) {
    // "Invalid regular expression: /(/: Unterminated group" — the last part is the useful one
    return `Not a valid regular expression: ${String((err as Error).message).split(': ').pop()}`;
  }
}

const FormShape = z.object({
  icon: z.string(),
  name: z.string(),
  tag: z.string(),
  cwd: z.string(),
  shell: z.enum(VALID_SHELLS),
  elevated: z.boolean(),
  notes: z.string(),
  multiStep: z.boolean(),
  steps: z.array(z.object({ value: z.string() })),
  stopOnStepError: z.boolean(),
  command: z.string(),
  background: z.boolean(),
  autoRestart: z.boolean(),
  stdinEnabled: z.boolean(),
  stdin: z.string(),
  env: z.array(z.object({ key: z.string(), value: z.string() })),
  captures: z.array(z.object({ variable: z.string(), pattern: z.string() })),
  sshHost: z.string(),
  sshPort: z.string(),
  sshUsername: z.string(),
  sshIdentityFile: z.string(),
  expectExitCode: z.string(),
  expectOutput: z.string(),
  runAfterId: z.string(),
  runBeforeId: z.string(),
  scheduleEnabled: z.boolean(),
  scheduleType: z.enum(VALID_SCHEDULE_TYPES),
  intervalMinutes: z.string(),
  dailyTime: z.string(),
  cronExpr: z.string(),
  // Fixed {{placeholder}} -> value overrides for THIS snippet's own schedule
  // (see @shared/types/paramValues.ts), keyed by placeholder name. A name with
  // no entry (or a blank one) falls back to a matching saved global variable
  // at run time.
  paramValues: z.record(z.string(), z.string()),
});

export type FormValues = z.infer<typeof FormShape>;

// Only what the chosen shell and toggles actually use is checked: a leftover
// in a hidden field must not block a save with an error nobody can see.
export const FormSchema = FormShape.superRefine((data, ctx) => {
  const report = (path: (string | number)[], message: string | null) => {
    if (message) ctx.addIssue({ code: 'custom', path, message });
  };

  report(['name'], data.name.trim() ? tooLongMessage(data.name.trim(), LIMITS.name) : 'Give it a name, so you can find it later');
  // Asked of the schema itself: it counts an emoji made of several parts as one character.
  const icon = data.icon.trim();
  report(['icon'], icon && SnippetSchema.parse({ icon }).icon !== icon ? 'Too long for an icon. Use one emoji or a few letters' : null);
  report(['tag'], tooLongMessage(data.tag.trim(), LIMITS.tag));
  report(['cwd'], tooLongMessage(data.cwd.trim(), LIMITS.cwd));
  report(['notes'], tooLongMessage(data.notes.trim(), LIMITS.notes));

  if (data.multiStep) {
    const filled = data.steps.filter((s) => s.value.trim()).length;
    report(['steps'], filled === 0 ? 'Add at least one step' : tooManyMessage(filled, LIMITS.steps, 'steps'));
    data.steps.forEach((s, i) => report(['steps', i, 'value'], tooLongMessage(s.value.trim(), LIMITS.step)));
  } else {
    report(['command'], data.command.trim() ? tooLongMessage(data.command.trim(), LIMITS.command) : 'Type the command to run');
    if (data.stdinEnabled) report(['stdin'], tooLongMessage(data.stdin, LIMITS.stdin));
  }

  data.env.forEach((e, i) => {
    report(['env', i, 'key'], !e.key.trim() && e.value ? 'Enter a name for this value, or remove the row' : tooLongMessage(e.key.trim(), LIMITS.envKey));
    report(['env', i, 'value'], tooLongMessage(e.value, LIMITS.envValue));
  });
  report(['env'], tooManyMessage(data.env.filter((e) => e.key.trim()).length, LIMITS.env, 'variables'));

  data.captures.forEach((c, i) => {
    const variable = c.variable.trim();
    const pattern = c.pattern.trim();
    report(['captures', i, 'variable'], !variable && pattern ? 'Enter the variable to save it to' : tooLongMessage(variable, LIMITS.captureVariable));
    report(['captures', i, 'pattern'], !pattern && variable ? 'Enter a regular expression that finds it' : tooLongMessage(pattern, LIMITS.capturePattern) ?? regexProblem(pattern));
  });
  report(['captures'], tooManyMessage(data.captures.filter((c) => c.variable.trim()).length, LIMITS.captures, 'saved values'));

  if (data.shell === 'ssh') {
    const port = Number(data.sshPort);
    report(['sshHost'], data.sshHost.trim() ? tooLongMessage(data.sshHost.trim(), LIMITS.sshHost) : 'Enter the server name or address');
    report(['sshPort'], data.sshPort.trim() && Number.isInteger(port) && port >= 1 && port <= 65535 ? null : '1 to 65535');
    report(['sshUsername'], tooLongMessage(data.sshUsername.trim(), LIMITS.sshUsername));
    report(['sshIdentityFile'], tooLongMessage(data.sshIdentityFile.trim(), LIMITS.sshIdentityFile));
  }

  report(['expectExitCode'], data.expectExitCode.trim() && !Number.isInteger(Number(data.expectExitCode)) ? 'Enter a whole number' : null);
  report(['expectOutput'], tooLongMessage(data.expectOutput.trim(), LIMITS.expectOutput));

  if (data.scheduleEnabled) {
    const problem = scheduleProblem(data);
    if (problem) report([problem.field], problem.message);
    const used = usedParamValues(data);
    Object.entries(used).forEach(([name, value]) => report(['paramValues', name], tooLongMessage(value, LIMITS.paramValue)));
    report(['paramValues'], tooManyMessage(Object.keys(used).length, LIMITS.paramValues, 'fixed values'));
  }
});

/** `tag` is the one the list is showing: a snippet made there belongs there. */
export function emptyForm(tag = ''): FormValues {
  return {
    icon: '', name: '', tag, cwd: '', shell: 'powershell', elevated: false, notes: '',
    multiStep: false, steps: [{ value: '' }, { value: '' }], stopOnStepError: false, command: '',
    background: false, autoRestart: false,
    stdinEnabled: false, stdin: '',
    env: [],
    captures: [],
    sshHost: '', sshPort: '22', sshUsername: '', sshIdentityFile: '',
    expectExitCode: '', expectOutput: '',
    runAfterId: '', runBeforeId: '',
    ...DEFAULT_SCHEDULE_FIELDS,
    paramValues: {},
  };
}

export function formFromSnippet(snippet: Snippet, candidates: Snippet[]): FormValues {
  const hasSteps = Boolean(snippet.steps && snippet.steps.length);
  const background = Boolean(snippet.background) && !hasSteps;
  // Only keep the reference if its target still actually exists among the
  // candidates (self excluded) — a stale id from a deleted snippet should
  // show as "not set," not silently persist forward on the next save.
  const runAfterId = snippet.runAfterThis && candidates.some((s) => s.id === snippet.runAfterThis) ? snippet.runAfterThis : '';
  const runBeforeId = snippet.runBefore && candidates.some((s) => s.id === snippet.runBefore) ? snippet.runBefore : '';
  return {
    icon: snippet.icon || '',
    name: snippet.name,
    tag: snippet.tag,
    cwd: snippet.cwd || '',
    shell: snippet.shell,
    elevated: Boolean(snippet.elevated) && snippet.shell === 'powershell',
    notes: snippet.notes || '',
    multiStep: hasSteps,
    steps: hasSteps ? snippet.steps!.map((value) => ({ value })) : [{ value: '' }, { value: '' }],
    stopOnStepError: Boolean(snippet.stopOnStepError),
    command: hasSteps ? '' : snippet.command,
    background,
    autoRestart: background && Boolean(snippet.autoRestart),
    stdinEnabled: Boolean(snippet.stdin),
    stdin: snippet.stdin || '',
    env: snippet.env || [],
    captures: snippet.captures || [],
    sshHost: snippet.ssh?.host || '',
    sshPort: String(snippet.ssh?.port || 22),
    sshUsername: snippet.ssh?.username || '',
    sshIdentityFile: snippet.ssh?.identityFile || '',
    expectExitCode: snippet.expect && snippet.expect.exitCode !== null ? String(snippet.expect.exitCode) : '',
    expectOutput: (snippet.expect && snippet.expect.outputContains) || '',
    runAfterId,
    runBeforeId,
    ...scheduleFieldsFrom(snippet.schedule),
    paramValues: snippet.schedule?.paramValues || {},
  };
}

function commandText(data: Pick<FormValues, 'multiStep' | 'command' | 'steps'>): { command: string; steps: string[] | null } {
  if (!data.multiStep) return { command: data.command.trim(), steps: null };
  const steps = data.steps.map((s) => s.value.trim()).filter(Boolean);
  return { command: steps.join('\n'), steps };
}

/** Every placeholder the snippet would have if it were saved now. */
export function formPlaceholders(data: Pick<FormValues, 'multiStep' | 'command' | 'steps' | 'env' | 'cwd' | 'stdinEnabled' | 'stdin'>): string[] {
  return snippetPlaceholders({ ...commandText(data), env: data.env, cwd: data.cwd, stdin: data.stdinEnabled && !data.multiStep ? data.stdin : null });
}

/** Fixed values for placeholders the snippet really has. A blank one means "use the global variable", not "the empty string". */
function usedParamValues(data: FormValues): Record<string, string> {
  const names = formPlaceholders(data);
  return Object.fromEntries(Object.entries(data.paramValues).filter(([name, value]) => names.includes(name) && value.trim() !== ''));
}

/** The snippet fields this form owns, from data FormSchema has accepted. `existing` is the snippet being edited. */
export function snippetFieldsFrom(data: FormValues, existing: Snippet | null) {
  const { command, steps } = commandText(data);
  const background = data.background && !steps;
  const env = data.env.map((e) => ({ key: e.key.trim(), value: e.value })).filter((e) => e.key);
  const captures = data.captures.map((c) => ({ variable: c.variable.trim(), pattern: c.pattern.trim() })).filter((c) => c.variable && c.pattern);
  const exitCode = data.expectExitCode.trim();
  const outputContains = data.expectOutput.trim();
  const paramValues = usedParamValues(data);
  return {
    name: data.name.trim(),
    tag: data.tag.trim() || 'misc',
    command,
    steps,
    cwd: data.cwd.trim() || null,
    shell: data.shell,
    elevated: data.elevated && data.shell === 'powershell',
    icon: data.icon.trim() || null,
    notes: data.notes.trim() || null,
    stdin: data.stdinEnabled ? data.stdin || null : null,
    env,
    expect: exitCode !== '' || outputContains ? { exitCode: exitCode !== '' ? Number(exitCode) : null, outputContains: outputContains || null } : null,
    runAfterThis: data.runAfterId || null,
    runBefore: data.runBeforeId || null,
    stopOnStepError: data.stopOnStepError,
    schedule: buildSchedule(data, existing?.schedule ?? null, Object.keys(paramValues).length > 0 ? paramValues : null),
    background,
    autoRestart: background && data.autoRestart,
    captures: captures.length ? captures : null,
    ssh:
      data.shell === 'ssh'
        ? { host: data.sshHost.trim(), port: Number(data.sshPort), username: data.sshUsername.trim(), identityFile: data.sshIdentityFile.trim() || null }
        : null,
  };
}

type ChainLinks = Pick<Snippet, 'id' | 'runBefore' | 'runAfterThis'>;

/**
 * The loop that `id`'s own "Run before"/"Run after" links would close, as ids
 * in run order with the first repeated at the end — or null. Only its own
 * links count: a loop that already exists elsewhere in the library is not
 * this form's doing, and must not stop an unrelated snippet from being saved.
 */
export function ownChainLoop(snippets: ChainLinks[], id: string): string[] | null {
  // runBefore: X runs, then s. runAfterThis: s runs, then Y.
  const next = new Map<string, string[]>(snippets.map((s) => [s.id, []]));
  for (const s of snippets) {
    if (s.runBefore) next.get(s.runBefore)?.push(s.id);
    if (s.runAfterThis && next.has(s.runAfterThis)) next.get(s.id)!.push(s.runAfterThis);
  }
  const path = (from: string, to: string): string[] | null => {
    const cameFrom = new Map<string, string | null>([[from, null]]);
    const queue = [from];
    for (const at of queue) {
      if (at === to) {
        const ids = [];
        for (let step: string | null = at; step !== null; step = cameFrom.get(step)!) ids.unshift(step);
        return ids;
      }
      for (const n of next.get(at) ?? []) {
        if (!cameFrom.has(n)) {
          cameFrom.set(n, at);
          queue.push(n);
        }
      }
    }
    return null;
  };

  const self = snippets.find((s) => s.id === id);
  const after = self?.runAfterThis && next.has(self.runAfterThis) ? path(self.runAfterThis, id) : null;
  if (after) return [id, ...after];
  const before = self?.runBefore && next.has(self.runBefore) ? path(id, self.runBefore) : null;
  return before ? [...before, id] : null;
}
