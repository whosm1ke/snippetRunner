// placeholderNames.ts — names in double braces that only look like a
// placeholder. One the app doesn't recognise (@shared/placeholders decides) is sent to the shell as typed, so {{api key}} looked
// like a placeholder and quietly wasn't one.
import { extractPlaceholders } from '@shared/placeholders';

export const NAME_RULE = 'letters, digits, _ and - with no spaces';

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
