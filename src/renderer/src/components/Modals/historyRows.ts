// historyRows.ts — how the History screen reads an entry of the run history:
// what ran, what started it, how it ended. An entry only stores text, so the
// rest is told from how the main process writes it.
import type { HistoryEntry, Snippet } from '@shared/types';
import type { RunState } from '../shared/StateIcon';
import { clock, dayHeading } from '../../lib/dayTime';
import { lastRunFrom } from '../../lib/lastRuns';

// What started a run is a part of the name: "Nightly backup (scheduled)"
// written by main, "Build (in pipeline Release)" by lib/executeSnippet.ts.
const STARTED_BY: Record<string, string> = {
  scheduled: 'scheduled',
  triggered: 'triggered',
  'file-watch': 'file changed',
  'scheduled group': 'scheduled',
  'scheduled pipeline': 'scheduled',
};
const NAME_AND_LABEL = new RegExp(`^(.*?) \\((${Object.keys(STARTED_BY).join('|')}|in (?:pipeline|group) .*)\\)$`, 's');

function startedBy(label: string): string {
  const name = /^in (?:pipeline|group) (.*)$/s.exec(label)?.[1];
  if (name === undefined) return STARTED_BY[label];
  return name.length > 30 ? `${name.slice(0, 29)}…` : name;
}

// A long script in a cell that shows one line would only make its tooltip cover the window.
const COMMAND_SHOWN = 300;

/** A command as one line of text. */
export function commandLine(command: string): string {
  const line = command.trim().replace(/\s*\r?\n\s*/g, ' ; ');
  return line.length > COMMAND_SHOWN ? `${line.slice(0, COMMAND_SHOWN)}…` : line;
}

export interface HistoryRow {
  entry: HistoryEntry;
  /** Set on the first run of each day. */
  heading: string | null;
  name: string;
  command: string;
  state: RunState;
  /** "12:41 · scheduled · 0.29 s" */
  meta: string;
}

function readName(entry: HistoryEntry, snippet: Snippet | undefined): { name: string; label: string } {
  const full = entry.snippetName || 'Untitled';
  const parts = full === snippet?.name ? null : NAME_AND_LABEL.exec(full);
  return parts ? { name: parts[1] || 'Untitled', label: parts[2] } : { name: full, label: '' };
}

function readCommand(entry: HistoryEntry, label: string): string {
  const parts = entry.command ? entry.command.split('\n---\n').length : 0;
  if (label === 'scheduled group') return `group, ${parts} snippet${parts === 1 ? '' : 's'}`;
  if (label === 'scheduled pipeline') return `pipeline, ${parts} step${parts === 1 ? '' : 's'}`;
  return commandLine(entry.command || '');
}

function readEntry(entry: HistoryEntry, snippets: Snippet[]): Omit<HistoryRow, 'heading'> {
  const snippet = snippets.find((s) => s.id === entry.snippetId);
  const { name, label } = readName(entry, snippet);
  const run = lastRunFrom(entry, snippet?.expect ?? null);
  return {
    entry,
    name,
    command: readCommand(entry, label),
    state: run.state,
    meta: [clock(new Date(entry.startedAt)), label && startedBy(label), run.short].filter(Boolean).join(' · '),
  };
}

/** Matches the output too: an error message or a host name finds the run that printed it. */
function matches(entry: HistoryEntry, query: string): boolean {
  return [entry.snippetName, entry.command, entry.stdoutPreview, entry.stderrPreview].some((text) => text?.toLowerCase().includes(query));
}

export function historyRows(entries: HistoryEntry[], snippets: Snippet[], query: string, now = new Date()): HistoryRow[] {
  const q = query.trim().toLowerCase();
  let day = '';
  return (q ? entries.filter((e) => matches(e, q)) : entries).map((entry) => {
    const heading = dayHeading(new Date(entry.startedAt), now);
    const isNew = heading !== day;
    day = heading;
    return { ...readEntry(entry, snippets), heading: isNew ? heading : null };
  });
}
