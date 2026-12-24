// shell/powershell.ts — the bits of PowerShell every PowerShell run needs
// around the user's own text.

// Force UTF-8 console/output encoding inside the PowerShell session so
// pipes, aliases and Cyrillic output come back decoded correctly.
export const PS_UTF8_PREAMBLE =
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
  '$OutputEncoding = [System.Text.Encoding]::UTF8; ' +
  'chcp 65001 > $null; ';

/**
 * `powershell -Command` turns every failure into exit code 1. This makes a
 * failing program's own code come through (a snippet that expects exit code
 * 5, a pipeline branching on it), and changes nothing about what counts as a
 * failure: only the last statement does, same as before. On lines of its own
 * so a trailing comment or backtick in the command can't swallow it.
 */
export function withRealExitCode(command: string): string {
  return `${command}\n\nif (-not $?) { if ($global:LASTEXITCODE) { exit $global:LASTEXITCODE } else { exit 1 } }`;
}
