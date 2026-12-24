// computedVariables.ts — a "computed" global variable (Variable.computed)
// is refreshed by running a snippet and capturing its trimmed stdout as
// the variable's value, either on demand (refresh-computed-variable IPC)
// or on its own interval (this file's own 30s tick, mirroring
// scheduler.ts's cadence but kept as its own small concern rather than
// bolted onto that file — a computed-variable refresh isn't a scheduled
// snippet run: it's silent (no history entry, no notification), since it's
// meant to feel like reading a live value, not "running a command").
import { readVariables, updateVariables } from './storage/variables';
import { findSnippet } from './storage/snippets';
import { executeSnippetOnce, hasUnresolvedPlaceholder, resolveSnippetForUnattended } from './unattendedRun';
import type { Variable } from '@shared/types';

const CHECK_INTERVAL_MS = 30 * 1000;

/** The variable's fresh value, or null when there is none to take: the source snippet was deleted, needs a value nobody set, or failed. The last good value then stays. */
async function computeValue(variable: Variable): Promise<string | null> {
  const source = variable.computed && findSnippet(variable.computed.snippetId);
  if (!source) return null;
  let runnable = source;
  if (hasUnresolvedPlaceholder(source)) {
    const { snippet, missing } = resolveSnippetForUnattended(source, readVariables());
    if (missing.length > 0) {
      console.error(`Variable "${variable.name}" not refreshed: "${source.name}" needs a value for ${missing.join(', ')}`);
      return null;
    }
    runnable = snippet;
  }
  const result = await executeSnippetOnce(runnable);
  if (result.code !== 0) {
    console.error(`Variable "${variable.name}" not refreshed: "${source.name}" failed with exit code ${result.code}`);
    return null;
  }
  return result.plainStdout.trim().slice(0, 2000);
}

async function runAndSave(variable: Variable): Promise<void> {
  const value = await computeValue(variable);
  if (value === null) return;
  // Into that variable only: a source can take a while, and the user may
  // edit the others meanwhile.
  updateVariables((variables) => {
    const target = variables.find((v) => v.id === variable.id);
    if (!target?.computed) return null; // deleted, or made a plain variable meanwhile
    target.value = value;
    target.computed.lastRefreshedAt = new Date().toISOString();
    return variables;
  });
}

// One refresh per variable at a time: asking again while its source is still
// running waits for that run instead of starting another.
const refreshing = new Map<string, Promise<void>>();

function refreshOne(variable: Variable): Promise<void> {
  const current = refreshing.get(variable.id);
  if (current) return current;
  const refresh = runAndSave(variable).finally(() => refreshing.delete(variable.id));
  refreshing.set(variable.id, refresh);
  return refresh;
}

/** Manually refreshes one variable right now — returns the full updated list (same shape every other variables IPC handler returns). */
export async function refreshComputedVariable(variableId: string): Promise<Variable[]> {
  const variable = readVariables().find((v) => v.id === variableId);
  if (variable) await refreshOne(variable);
  return readVariables();
}

// When each variable was last tried on its interval. `lastRefreshedAt` only
// moves on success, and a failing source must not run on every tick.
const lastTried = new Map<string, number>();

export async function tickComputedVariables(now = Date.now()): Promise<void> {
  const due = readVariables().filter((v) => {
    if (!v.computed || v.computed.refreshMode !== 'interval') return false;
    const refreshed = v.computed.lastRefreshedAt ? new Date(v.computed.lastRefreshedAt).getTime() : 0;
    return now - Math.max(refreshed, lastTried.get(v.id) ?? 0) >= v.computed.intervalMinutes * 60000;
  });
  due.forEach((v) => lastTried.set(v.id, now));
  await Promise.all(due.map(refreshOne));
}

export function startComputedVariablesTicker(): void {
  setInterval(() => {
    tickComputedVariables().catch((err) => console.error('Computed-variable tick failed:', err));
  }, CHECK_INTERVAL_MS);
}
