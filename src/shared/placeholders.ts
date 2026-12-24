// placeholders.ts — the one definition of `{{placeholder}}`: which names
// count, where in a snippet they are looked for, and how values are filled
// in. Shared because a run with a form (renderer) and one with nobody there
// (main: schedules, triggers, watchers) must agree on it exactly — a name
// only one of them recognizes is passed to the shell literally by the other.
import type { Snippet } from './types';

// Any alphabet, not just Latin ("{{хост}}"), plus a hyphen inside the name.
// Still no dots or leading punctuation, so a docker/Go format string such as
// {{.Names}} keeps passing through untouched.
export const PLACEHOLDER_RE = /\{\{\s*([\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*)\s*\}\}/gu;

export function extractPlaceholders(text: string | null | undefined): string[] {
  if (!text) return [];
  const names = new Set<string>();
  for (const m of text.matchAll(PLACEHOLDER_RE)) names.add(m[1]);
  return Array.from(names);
}

/** Fills in the names `values` knows. The others stay as they are — blanking them would quietly turn `robocopy {{src}} {{dst}}` into a different command. */
export function substituteAll(text: string, values: Record<string, string> | null | undefined): string {
  if (!values) return text;
  return text.replace(PLACEHOLDER_RE, (whole, name) => (Object.hasOwn(values, name) ? values[name] : whole));
}

export function runnableTextOf(snippet: Pick<Snippet, 'steps' | 'command'>): string {
  return snippet.steps && snippet.steps.length ? snippet.steps.join('\n') : snippet.command;
}

/** Every distinct `{{placeholder}}` a run of `snippet` needs a value for — in the command or steps first, then in the other fields that are handed to the run: environment variable values, working directory and stdin. */
export function snippetPlaceholders(snippet: Pick<Snippet, 'steps' | 'command' | 'env' | 'cwd' | 'stdin'>): string[] {
  return extractPlaceholders([runnableTextOf(snippet), ...(snippet.env || []).map((e) => e.value), snippet.cwd, snippet.stdin].filter(Boolean).join('\n'));
}

/** `snippet` with `values` filled in everywhere snippetPlaceholders() looks. */
export function resolveSnippet(snippet: Snippet, values: Record<string, string> | null | undefined): Snippet {
  if (!values) return snippet;
  return {
    ...snippet,
    command: substituteAll(snippet.command, values),
    steps: snippet.steps && snippet.steps.map((s) => substituteAll(s, values)),
    env: snippet.env && snippet.env.map((e) => ({ ...e, value: substituteAll(e.value, values) })),
    cwd: snippet.cwd && substituteAll(snippet.cwd, values),
    stdin: snippet.stdin && substituteAll(snippet.stdin, values),
  };
}
