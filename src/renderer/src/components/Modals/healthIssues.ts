// healthIssues.ts — when Health should worry about a snippet's folder or its
// last run. Kept apart from HealthModal.tsx because the exceptions are the
// point: a warning about something that works teaches people to ignore them.
import type { HistoryEntry, Snippet } from '@shared/types';
import { extractPlaceholders } from '../../lib/utils';

/** The folder to look for on this PC — null when there's none, when it's on the SSH host, or when it's only known once its {{placeholder}} is filled in. */
export function localFolderToCheck(snippet: Pick<Snippet, 'cwd' | 'shell'>): string | null {
  if (!snippet.cwd || snippet.shell === 'ssh' || extractPlaceholders(snippet.cwd).length > 0) return null;
  return snippet.cwd;
}

// History keeps only the start of the output (main/ipc.ts, unattendedRun.ts).
const STDOUT_KEPT = 4000;
const STDERR_KEPT = 2000;

/** What went wrong in a snippet's most recent run, judged by the snippet's own expectations where it has them. */
export function lastRunProblem(snippet: Pick<Snippet, 'expect'>, last: HistoryEntry | undefined): string | null {
  if (!last) return null;
  const stdout = last.stdoutPreview || '';
  const stderr = last.stderrPreview || '';
  if (stderr.startsWith('Skipped — ')) return 'Last run was skipped: a value for a {{placeholder}} was missing';

  const expected = snippet.expect?.exitCode ?? null;
  if (last.exitCode !== (expected ?? 0)) return `Last run failed (exit code ${last.exitCode}${expected === null ? '' : `, expected ${expected}`})`;

  const text = snippet.expect?.outputContains;
  const outputIsWhole = stdout.length < STDOUT_KEPT && stderr.length < STDERR_KEPT;
  if (text && outputIsWhole && !`${stdout}\n${stderr}`.includes(text)) return `Last run finished, but its output did not contain "${text}"`;
  return null;
}
