// storage/groups.ts — named, saved sets of snippets ({id, name, snippetIds})
// that can be run together on demand without reselecting them each time.
// The schema itself (GroupSchema, @shared/types/group.ts) is the single
// source of truth for both the Group type and the backfill/coercion logic
// that runs on both read and write. Deliberately just a list of ids, not a
// copy of the snippets themselves — a group always reflects each member's
// current command/tag/etc., and a snippetId with nothing behind it any more
// (the snippet was deleted) is simply skipped wherever a group is resolved
// into runnable snippets.
import fs from 'node:fs';
import { GROUPS_FILE } from '../paths';
import { readJsonFileSafe, writeJsonFileAtomic } from '../json-file';
import { pushToWindow } from '../window-push';
import { keepInventedIds } from './ids';
import { mergeRunStats } from './run-stats';
import type { Group } from '@shared/types';
import { GroupSchema } from '@shared/types';

/** Thin, still-exported wrapper around GroupSchema.parse(). */
export function sanitizeGroup(g: unknown): Group {
  return GroupSchema.parse(g);
}

export function readGroups(): Group[] {
  if (!fs.existsSync(GROUPS_FILE)) return [];
  const parsed = readJsonFileSafe<Group[]>(GROUPS_FILE, [], Array.isArray);
  const groups = parsed.map(sanitizeGroup);
  keepInventedIds(parsed, () => writeGroups(groups));
  return groups;
}

export function writeGroups(groups: unknown): Group[] {
  const sanitized = Array.isArray(groups) ? groups.map(sanitizeGroup) : [];
  writeJsonFileAtomic(GROUPS_FILE, sanitized);
  return sanitized;
}

/** The main process's own way to change groups — same contract as snippets.ts's updateSnippets(). */
export function updateGroups(mutate: (groups: Group[]) => Group[] | null): Group[] {
  const current = readGroups();
  const next = mutate(current);
  if (!next) return current;
  const saved = writeGroups(next);
  pushToWindow('groups-changed', saved);
  return saved;
}

/** Saves the window's whole edited list, keeping newer run stats that the main process wrote since the window last loaded it. */
export function saveGroupsFromWindow(groups: unknown): Group[] {
  if (!Array.isArray(groups)) throw new Error('Groups payload must be an array.');
  return writeGroups(mergeRunStats(groups.map(sanitizeGroup), readGroups()));
}

/** Counts one finished run of a whole group — same rules as snippets.ts's recordSnippetRun(). */
export function recordGroupRun(groupId: string): void {
  try {
    updateGroups((groups) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) return null;
      group.runCount += 1;
      group.lastRunAt = new Date().toISOString();
      return groups;
    });
  } catch (err) {
    console.error('Could not record a group run:', err);
  }
}
