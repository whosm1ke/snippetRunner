// snippetLimits.ts — how long a snippet's text fields may be, and a check
// that names the first one that is too long. SnippetSchema cuts at these
// lengths so a hand-edited file can't break the app, but a cut command is a
// different command: anything a person is saving or importing must be
// refused with this message instead.
export const SNIPPET_LIMITS = {
  command: 5000,
  steps: 20,
  stdin: 5000,
  cwd: 1000,
  notes: 2000,
  env: 20,
  envKey: 100,
  envValue: 2000,
  captures: 10,
  capturePattern: 500,
  paramValue: 2000,
} as const;

type Raw = Record<string, unknown>;
const count = (n: number): string => n.toLocaleString('en-US');

/** What is too long in this snippet, as a sentence for the user — or null if everything fits. */
export function findOverlongField(raw: unknown): string | null {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Raw;
  const steps = Array.isArray(s.steps) ? s.steps.filter(Boolean) : [];
  const env = Array.isArray(s.env) ? (s.env as Raw[]).filter((e) => e?.key) : [];
  const captures = Array.isArray(s.captures) ? (s.captures as Raw[]).filter((c) => c?.variable && c?.pattern) : [];
  const paramValues = Object.entries(((s.schedule as Raw | null)?.paramValues as Raw | null) ?? {});

  const texts: [label: string, value: unknown, limit: number][] = [
    // With steps, `command` is only their joined text for searching.
    ...(steps.length === 0 ? [['The command', s.command, SNIPPET_LIMITS.command] as [string, unknown, number]] : []),
    ...steps.map((step, i): [string, unknown, number] => [`Step ${i + 1}`, step, SNIPPET_LIMITS.command]),
    ['The stdin text', s.stdin, SNIPPET_LIMITS.stdin],
    ['The folder it runs in', s.cwd, SNIPPET_LIMITS.cwd],
    ['The notes text', s.notes, SNIPPET_LIMITS.notes],
    ...env.flatMap((e): [string, unknown, number][] => [
      ['An environment variable name', e.key, SNIPPET_LIMITS.envKey],
      [`The environment variable ${String(e.key).slice(0, 40)}`, e.value, SNIPPET_LIMITS.envValue],
    ]),
    ...captures.map((c): [string, unknown, number] => [`The capture pattern for ${String(c.variable).slice(0, 40)}`, c.pattern, SNIPPET_LIMITS.capturePattern]),
    ...paramValues.map(([name, value]): [string, unknown, number] => [`The schedule's value for ${name.slice(0, 40)}`, value, SNIPPET_LIMITS.paramValue]),
  ];
  for (const [label, value, limit] of texts) {
    const length = value == null ? 0 : String(value).length;
    if (length > limit) return `${label} is ${count(length)} characters long, and the limit is ${count(limit)}.`;
  }

  const lists: [label: string, length: number, limit: number][] = [
    ['steps', steps.length, SNIPPET_LIMITS.steps],
    ['environment variables', env.length, SNIPPET_LIMITS.env],
    ['captures', captures.length, SNIPPET_LIMITS.captures],
  ];
  for (const [label, length, limit] of lists) {
    if (length > limit) return `There are ${length} ${label}, and the limit is ${limit}.`;
  }
  return null;
}
