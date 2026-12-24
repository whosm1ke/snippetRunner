// placeholderNames.ts — which names work as a {{placeholder}}. The app only
// recognises Latin letters, digits and _ (PLACEHOLDER_RE in lib/utils.ts);
// anything else is sent to the shell as typed, so {{my-server}} or {{сервер}}
// looked like a placeholder and quietly wasn't one.

export const NAME_RULE = 'Latin letters, digits and _';

export function isUsableName(name: string): boolean {
  return /^[a-zA-Z0-9_]+$/.test(name);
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
