// placeholderNames.ts — which {{placeholders}} a snippet has, and which names
// only look like one. A name the app doesn't recognise (PLACEHOLDER_RE in
// lib/utils.ts decides) is sent to the shell as typed, so {{api key}} looked
// like a placeholder and quietly wasn't one.
import type { Snippet } from '@shared/types';
import { extractPlaceholders } from '../../lib/utils';

export const NAME_RULE = 'letters, digits, _ and - with no spaces';

/** Every placeholder a run of this snippet fills in: in the command or steps, and in the environment values, folder and stdin that go with it. */
export function placeholdersOf(s: Pick<Snippet, 'command' | 'steps' | 'env' | 'cwd' | 'stdin'>): string[] {
  const text = s.steps && s.steps.length ? s.steps : [s.command];
  return extractPlaceholders([...text, ...(s.env ?? []).map((e) => e.value), s.cwd ?? '', s.stdin ?? ''].join('\n'));
}

export function isUsableName(name: string): boolean {
  return extractPlaceholders(`{{${name}}}`)[0] === name;
}

/**
 * Names in double braces that look meant as placeholders but won't be filled
 * in. Deliberately narrow: words with spaces or hyphens only, because braces
 * around anything else are ordinary syntax elsewhere, e.g. Docker's
 * `--format "{{.Names}}"` or `{{json .}}`.
 */
export function unusablePlaceholders(text: string): string[] {
  const names = Array.from(text.matchAll(/\{\{\s*([\p{L}\p{N}_][\p{L}\p{N}_ -]*?)\s*\}\}/gu), (m) => m[1]);
  return Array.from(new Set(names)).filter((name) => !isUsableName(name));
}
