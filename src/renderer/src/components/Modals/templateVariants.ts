// templateVariants.ts — the text half of "Generate variants": one snippet and
// a list of values in, one concrete snippet per value out.
import type { Snippet } from '@shared/types';
import { PLACEHOLDER_RE, newId } from '../../lib/utils';
import { tooLongMessage } from '../shared/tooLong';
import { LIMITS } from './editorForm';

/**
 * Puts `value` in place of one placeholder and leaves every other one for the
 * run to ask about. lib/utils.ts's substituteAll() is for a run, where every
 * value is known: a name it has no value for becomes empty, which here turned
 * `robocopy {{src}} {{dst}}` into `robocopy C:\a `.
 */
export function fillPlaceholder(text: string, name: string, value: string): string {
  return text.replace(PLACEHOLDER_RE, (whole, found) => (found === name ? value : whole));
}

/** One value per line; blank lines and repeated values don't make a snippet of their own. */
export function parseValues(text: string): string[] {
  return Array.from(new Set(text.split('\n').map((v) => v.trim()).filter(Boolean)));
}

/** `{{value}}` in the pattern stands for the value; without it all variants would get the same name. */
export function variantName(pattern: string, original: string, value: string): string {
  return (pattern.trim() || `${original} ({{value}})`).replace(/\{\{\s*value\s*\}\}/gi, () => value);
}

export function createVariants(snippet: Snippet, placeholder: string, values: string[], namePattern: string): Snippet[] {
  return values.map((value) => ({
    ...snippet,
    id: newId('snip'),
    name: variantName(namePattern, snippet.name, value),
    command: fillPlaceholder(snippet.command, placeholder, value),
    steps: snippet.steps ? snippet.steps.map((s) => fillPlaceholder(s, placeholder, value)) : null,
    env: snippet.env ? snippet.env.map((e) => ({ ...e, value: fillPlaceholder(e.value, placeholder, value) })) : null,
    cwd: snippet.cwd && fillPlaceholder(snippet.cwd, placeholder, value),
    stdin: snippet.stdin && fillPlaceholder(snippet.stdin, placeholder, value),
    pinned: false,
    runCount: 0,
    lastRunAt: null,
    // "Never ran", or the original's last run long ago, would make the
    // scheduler start every variant within seconds.
    schedule: snippet.schedule && { ...snippet.schedule, lastRunAt: new Date().toISOString() },
    externalSource: null,
  }));
}

/** The first variant that would be cut on saving, in words; null when all fit. */
export function variantsProblem(variants: Snippet[]): string | null {
  for (const v of variants) {
    const name = tooLongMessage(v.name, LIMITS.name);
    if (name) return `The name "${v.name.slice(0, 40)}…" does not fit. ${name}.`;
    // `command` of a sequence is only its steps joined for searching
    const text = v.steps ? v.steps.map((s) => tooLongMessage(s, LIMITS.step)).find(Boolean) : tooLongMessage(v.command, LIMITS.command);
    if (text) return `The command of "${v.name}" does not fit. ${text}.`;
  }
  return null;
}
