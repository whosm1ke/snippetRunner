// shell/elevated.ts — "Run as Administrator": a PowerShell command run by a
// second, elevated PowerShell, with its output brought back.
//
// -Verb RunAs goes through ShellExecute, and ShellExecute can't redirect a
// child's stdout/stderr at all — combining -Verb with -RedirectStandard*
// isn't just unsupported, PowerShell refuses to even start the command
// ("Parameter set cannot be resolved…"). So the elevated child does its OWN
// redirection into two temp files. Their paths are made up here in Node, so
// both scripts can hold the same ones; the *outer* (non-elevated) script
// waits for the child (`-Wait -PassThru` — fine alongside -Verb), reads the
// files back and prints stdout, stderr and the child's exit code separated
// by a marker. Node's own exit code only ever reflects that outer script.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { psQuote } from '../ps-quote';
import { PS_UTF8_PREAMBLE } from './powershell';
import { runProcess, type ProcessOptions } from './run-process';
import type { RunResult } from '@shared/types';

const MARKER = '###SNIPPET_RUNNER_STDERR_MARKER###';
const NOT_STARTED = 'not-started';
// Windows allows 32,767 characters for the whole command line.
const MAX_ENCODED_LENGTH = 30000;

export interface ElevatedCommand {
  command: string;
  cwd?: string | null;
  /** The snippet's own variables. Set inside the script: an elevated process gets a fresh environment, not ours. */
  env?: Record<string, string> | null;
  stdin?: string | null;
}

/** The script the elevated PowerShell runs. The command is compiled from a string instead of being pasted in, so whatever is in it — a trailing comment, an unbalanced brace — can only break itself, and says so. */
export function innerScript({ command, cwd, env, stdin }: ElevatedCommand, outFile: string, errFile: string): string {
  const input = stdin ? `(${psQuote(stdin)} -split "\\r?\\n") | ` : '';
  return [
    PS_UTF8_PREAMBLE,
    ...Object.entries(env ?? {}).map(([key, value]) => `Set-Item -LiteralPath ${psQuote(`Env:${key}`)} -Value ${psQuote(value)}`),
    '$code = 1',
    '$global:LASTEXITCODE = 0',
    'try {',
    cwd ? `  Set-Location -LiteralPath ${psQuote(cwd)} -ErrorAction Stop` : '',
    // Recorded right after the last statement: outside the block `$?` would
    // only say that the block itself was started.
    `  $run = [scriptblock]::Create(${psQuote(`${command}\n\n$global:SnippetSucceeded = $?`)})`,
    `  ${input}& $run 1> ${psQuote(outFile)} 2> ${psQuote(errFile)}`,
    '  if ($global:SnippetSucceeded) { $code = 0 } elseif ($global:LASTEXITCODE) { $code = $global:LASTEXITCODE }',
    '} catch {',
    // A terminating error (throw, a syntax error) skips the redirection.
    `  $_ | Out-String | Out-File -Append -LiteralPath ${psQuote(errFile)}`,
    '}',
    'exit $code',
  ].filter(Boolean).join('\n');
}

/** The script our own, non-elevated PowerShell runs. */
export function outerScript(encodedInner: string, outFile: string, errFile: string): string {
  const readBack = (variable: string, file: string): string => `  if (Test-Path -LiteralPath ${psQuote(file)}) { ${variable} = Get-Content -LiteralPath ${psQuote(file)} -Raw -Encoding UTF8 };`;
  return [
    PS_UTF8_PREAMBLE,
    '$code = 1; $outText = ""; $errText = "";',
    'try {',
    '  $proc = Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru ' +
      `-ArgumentList @('-NoProfile','-NonInteractive','-EncodedCommand','${encodedInner}');`,
    '  $code = $proc.ExitCode;',
    // Missing only when the UAC prompt was dismissed before the child ran.
    readBack('$outText', outFile),
    readBack('$errText', errFile),
    '} catch {',
    // The UAC prompt itself was dismissed/denied, so the command never
    // started: that's this run's own stderr, not an unexplained exit 1.
    `  $errText = $_.Exception.Message; $code = '${NOT_STARTED}';`,
    '} finally {',
    `  Remove-Item -LiteralPath ${psQuote(outFile)},${psQuote(errFile)} -Force -ErrorAction SilentlyContinue;`,
    '}',
    'Write-Output $outText;',
    `Write-Output '${MARKER}';`,
    'Write-Output $errText;',
    `Write-Output '${MARKER}';`,
    'Write-Output $code;',
  ].join(' ');
}

/** Takes the outer script's output apart again, or null if it never got that far. */
export function parseOutput(text: string): RunResult | null {
  const parts = text.split(MARKER);
  if (parts.length !== 3) return null;
  if (parts[2].trim() === NOT_STARTED) {
    return { stdout: '', stderr: `${parts[1].trim()}\nTo run it, choose Yes when Windows asks.`.trim(), code: 1, stopReason: 'not-elevated' };
  }
  const code = Number.parseInt(parts[2].trim(), 10);
  return { stdout: parts[0].trim(), stderr: parts[1].trim(), code: Number.isNaN(code) ? 1 : code };
}

export async function runElevated(command: ElevatedCommand, options: Pick<ProcessOptions, 'env' | 'timeLimitMs'>): Promise<RunResult> {
  const tempFile = (extension: string): string => path.join(os.tmpdir(), `sniprun-${crypto.randomBytes(8).toString('hex')}.${extension}`);
  const outFile = tempFile('out');
  const errFile = tempFile('err');
  const encoded = Buffer.from(innerScript(command, outFile, errFile), 'utf16le').toString('base64');
  if (encoded.length > MAX_ENCODED_LENGTH) {
    return { stdout: '', stderr: 'This command is too long to run as Administrator. Put it in a .ps1 file and run that file instead.', code: 1 };
  }

  const result = await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', outerScript(encoded, outFile, errFile)], options);
  const parsed = parseOutput(result.stdout);
  if (parsed) return parsed;

  // The outer script was stopped or never ran, so it didn't clean up either.
  for (const file of [outFile, errFile]) fs.rm(file, { force: true }, () => {});
  if (result.notFound) return { stdout: '', stderr: 'Could not find powershell.exe.', code: 127 };
  const note = result.stopReason ? '\nIt may still be running as Administrator: that can\'t be stopped from here.' : '';
  return { stdout: result.stdout, stderr: result.stderr + note, code: result.code || 1, stopReason: result.stopReason };
}
