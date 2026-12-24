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
import { executeSnippetOnce } from './unattendedRun';
import type { Variable } from '@shared/types';

const CHECK_INTERVAL_MS = 30 * 1000;

/** The variable's fresh value, or null when there is none to take. */
async function computeValue(variable: Variable): Promise<string | null> {
  const snippet = variable.computed && findSnippet(variable.computed.snippetId);
  if (!snippet) return null; // its source snippet was deleted — leave the last-known value alone
  const result = await executeSnippetOnce(snippet);
  return result.stdout.trim().slice(0, 2000);
}

/** Runs a computed variable's source and saves the result into that variable only: a source can take a while, and the user may edit the others meanwhile. */
async function refreshOne(variable: Variable): Promise<void> {
  const value = await computeValue(variable);
  if (value === null) return;
  updateVariables((variables) => {
    const target = variables.find((v) => v.id === variable.id);
    if (!target?.computed) return null; // deleted, or made a plain variable meanwhile
    target.value = value;
    target.computed.lastRefreshedAt = new Date().toISOString();
    return variables;
  });
}

/** Manually refreshes one variable right now — returns the full updated list (same shape every other variables IPC handler returns). */
export async function refreshComputedVariable(variableId: string): Promise<Variable[]> {
  const variable = readVariables().find((v) => v.id === variableId);
  if (variable) await refreshOne(variable);
  return readVariables();
}

async function tickComputedVariables(): Promise<void> {
  const now = Date.now();
  for (const v of readVariables()) {
    if (!v.computed || v.computed.refreshMode !== 'interval') continue;
    const last = v.computed.lastRefreshedAt ? new Date(v.computed.lastRefreshedAt).getTime() : 0;
    if (now - last < v.computed.intervalMinutes * 60000) continue;
    // eslint-disable-next-line no-await-in-loop
    await refreshOne(v);
  }
}

export function startComputedVariablesTicker(): void {
  setInterval(() => {
    tickComputedVariables().catch((err) => console.error('Computed-variable tick failed:', err));
  }, CHECK_INTERVAL_MS);
}
