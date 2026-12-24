// run-log.ts — writes one finished run to the history. The only way in:
// every kind of run (from the window, scheduled, triggered, a pipeline, a
// group) goes through logRun(), because history.json is plain text and a
// secret variable's value must never end up in it. In the command the value
// becomes `{{name}}` again, which is also what lets "Re-run" fill it back
// in; in the output it becomes ••••.
import { newId } from '@shared/id';
import { appendHistory } from './storage/history';
import { readVariables } from './storage/variables';
import type { ParamValues } from '@shared/types';

export interface Secret {
  name: string;
  value: string;
}

const STDOUT_PREVIEW = 4000;
const STDERR_PREVIEW = 2000;
const MASK = '••••';

let lastKnown: Secret[] | null = null;

/** Every secret variable's value right now — or as last read, if the file is locked at the moment; null if it never could be. `overrides` are values given to this run only: one for a secret variable's name is just as secret. */
export function currentSecrets(overrides?: ParamValues): Secret[] | null {
  let names: string[] = [];
  try {
    const secret = readVariables().filter((v) => v.secret);
    names = secret.map((v) => v.name);
    lastKnown = secret.filter((v) => v.value).map(({ name, value }) => ({ name, value }));
  } catch {
    names = lastKnown?.map((s) => s.name) ?? [];
  }
  const given = names.flatMap((name) => (overrides?.[name] ? [{ name, value: overrides[name] }] : []));
  return lastKnown && [...lastKnown, ...given];
}

/** Replaces every secret value in `text`. All of them in one pass, longest first: one value can contain another, or the name put in for another. */
export function hideSecrets(text: string, secrets: Secret[], replaceWith: (secret: Secret) => string): string {
  const byValue = new Map(secrets.map((s) => [s.value.replace(/\r\n/g, '\n'), s]));
  const values = [...byValue.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
  if (values.length === 0 || !text) return text;
  const pattern = values.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\n/g, '\\r?\\n')).join('|');
  return text.replace(new RegExp(pattern, 'g'), (found) => replaceWith(byValue.get(found.replace(/\r\n/g, '\n'))!));
}

export interface FinishedRun {
  snippetId: string | null;
  snippetName: string;
  command: string;
  exitCode: number;
  startedAt: number;
  stdout: string;
  stderr: string;
  /** What currentSecrets() said before the run: a value replaced while it ran was still the one it used. */
  secretsBefore: Secret[] | null;
}

export function logRun(run: FinishedRun): void {
  const after = currentSecrets();
  const secrets = run.secretsBefore && after ? [...run.secretsBefore, ...after] : (after ?? run.secretsBefore);
  // Without knowing the secrets nothing can be hidden, so nothing is kept.
  const inCommand = (text: string): string => (secrets ? hideSecrets(text, secrets, (s) => `{{${s.name}}}`) : '(not saved: variables.json could not be read, so secret values could not be hidden)');
  const inOutput = (text: string, limit: number): string => (secrets ? hideSecrets(text, secrets, () => MASK).slice(0, limit) : '');
  appendHistory({
    id: newId('run'),
    snippetId: run.snippetId,
    snippetName: run.snippetName,
    command: inCommand(run.command),
    exitCode: run.exitCode,
    startedAt: new Date(run.startedAt).toISOString(),
    durationMs: Date.now() - run.startedAt,
    stdoutPreview: inOutput(run.stdout, STDOUT_PREVIEW),
    stderrPreview: inOutput(run.stderr, STDERR_PREVIEW),
  });
}
