// healthIssues.ts — what the Problems screen lists: a folder that is
// gone, a link to a deleted snippet, a last run that failed. Kept apart from
// HealthModal.tsx because the exceptions are the point: a warning about
// something that works teaches people to ignore them.
import type { HistoryEntry, Snippet } from '@shared/types';
import { pastMoment } from '../../lib/dayTime';
import { extractPlaceholders } from '../../lib/utils';

/** The folder to look for on this PC — null when there's none, when it's on the SSH host, or when it's only known once its {{placeholder}} is filled in. */
export function localFolderToCheck(snippet: Pick<Snippet, 'cwd' | 'shell'>): string | null {
  if (!snippet.cwd || snippet.shell === 'ssh' || extractPlaceholders(snippet.cwd).length > 0) return null;
  return snippet.cwd;
}

// History keeps only the start of the output (main/ipc.ts, unattendedRun.ts).
const STDOUT_KEPT = 4000;
const STDERR_KEPT = 2000;

/** Whether this run never happened because a {{placeholder}} had no value (written by main/unattendedRun.ts). */
export function wasSkipped(run: HistoryEntry): boolean {
  return (run.stderrPreview || '').startsWith('Skipped — ');
}

/** What went wrong in a snippet's most recent run, judged by the snippet's own expectations where it has them. */
export function lastRunProblem(snippet: Pick<Snippet, 'expect'>, last: HistoryEntry | undefined, now = new Date()): string | null {
  if (!last) return null;
  const when = pastMoment(new Date(last.startedAt), now);
  if (wasSkipped(last)) return `Skipped ${when}: a {{placeholder}} had no value`;

  const stdout = last.stdoutPreview || '';
  const stderr = last.stderrPreview || '';
  const expected = snippet.expect?.exitCode ?? null;
  if (last.exitCode !== (expected ?? 0)) {
    if (expected !== null) return `Failed ${when}: exit code ${last.exitCode} instead of ${expected}`;
    const why = stderr.split('\n').map((line) => line.trim()).find(Boolean); // what the command itself says is wrong comes first
    return why ? `Failed ${when}: ${why}` : `Failed ${when} with exit code ${last.exitCode}`;
  }

  const text = snippet.expect?.outputContains;
  const outputIsWhole = stdout.length < STDOUT_KEPT && stderr.length < STDERR_KEPT;
  if (text && outputIsWhole && !`${stdout}\n${stderr}`.includes(text)) return `Ran ${when}, but its output did not contain “${text}”`;
  return null;
}

export interface SnippetIssues {
  snippet: Snippet;
  /** 'error' only if all there is to say is that the last run failed; the rest can be put right before the next one. */
  state: 'warning' | 'error';
  texts: string[];
  folderGone: boolean;
  /** Its last run, if that is one of the problems. */
  run: HistoryEntry | null;
}

/** Every snippet that needs a look. `missingFolders` are those of localFolderToCheck() that don't exist. */
export function findIssues(snippets: Snippet[], history: HistoryEntry[], missingFolders: Set<string>, now = new Date()): SnippetIssues[] {
  const ids = new Set(snippets.map((s) => s.id));
  const lastRuns = new Map<string, HistoryEntry>();
  for (const run of history) { // newest first
    if (run.snippetId && !lastRuns.has(run.snippetId)) lastRuns.set(run.snippetId, run);
  }
  return snippets
    .map((snippet) => {
      const folder = localFolderToCheck(snippet);
      const last = lastRuns.get(snippet.id);
      const folderGone = folder !== null && missingFolders.has(folder);
      const broken = [
        folderGone && `The folder it runs in no longer exists: ${folder}`,
        snippet.runBefore && !ids.has(snippet.runBefore) && 'The snippet that should run first was deleted',
        snippet.runAfterThis && !ids.has(snippet.runAfterThis) && 'The snippet that should run next was deleted',
      ].filter((text): text is string => Boolean(text));
      const problem = lastRunProblem(snippet, last, now);
      const failed = problem !== null && !wasSkipped(last!);
      return { snippet, state: broken.length === 0 && failed ? 'error' as const : 'warning' as const, texts: problem ? [...broken, problem] : broken, folderGone, run: problem ? last! : null };
    })
    .filter(({ texts }) => texts.length > 0);
}
