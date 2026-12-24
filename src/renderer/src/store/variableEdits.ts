// variableEdits.ts — what the Global variables dialog does to the list, as
// pure functions: applying edits by id, and what's wrong with a row.
import type { Variable, ComputedConfig } from '@shared/types';
import { NAME_RULE, isUsableName } from '../components/shared/placeholderNames';
import { tooLongMessage } from '../components/shared/tooLong';

/** Changes to one variable. `computed` is merged into what's there, or removes it when null. */
export type VariablePatch = Partial<Pick<Variable, 'name' | 'value' | 'secret'>> & { computed?: Partial<ComputedConfig> | null };

const NEW_COMPUTED: ComputedConfig = { snippetId: '', refreshMode: 'manual', intervalMinutes: 60, lastRefreshedAt: null };

// VariableSchema (@shared/types/variable.ts) cuts anything beyond these silently.
export const VARIABLE_LIMITS = { name: 100, value: 2000 };

function patched(v: Variable, { computed, ...patch }: VariablePatch): Variable {
  return { ...v, ...patch, computed: computed === undefined ? v.computed : computed && { ...NEW_COMPUTED, ...v.computed, ...computed } };
}

/** A row somebody added and never filled in — not worth keeping in the file. */
function isBlank(v: Variable): boolean {
  return !v.name && !v.value && !v.computed;
}

/**
 * Applies `patches` by id. By id rather than by position, because the list
 * can be replaced at any moment by a refresh or a run's capture. `unsaved`
 * are added rows that are still blank; one that gets a name or a value moves
 * to the end of the saved list.
 */
export function applyVariablePatches(saved: Variable[], unsaved: Variable[], patches: Map<string, VariablePatch>): { saved: Variable[]; unsaved: Variable[] } {
  const apply = (v: Variable) => {
    const patch = patches.get(v.id);
    return patch ? patched(v, patch) : v;
  };
  const rows = unsaved.map(apply);
  return { saved: [...saved.map(apply), ...rows.filter((v) => !isBlank(v))], unsaved: rows.filter(isBlank) };
}

/** What can't be stored, and would be cut if it were. */
export function tooLongProblem(patch: VariablePatch): string | null {
  const name = tooLongMessage(patch.name ?? '', VARIABLE_LIMITS.name);
  return name ? `The name is ${name.charAt(0).toLowerCase()}${name.slice(1)}` : tooLongMessage(patch.value ?? '', VARIABLE_LIMITS.value);
}

/** Why this variable is saved but won't fill in anything. */
export function nameProblem(variable: Variable, all: Variable[]): string | null {
  const { name } = variable;
  if (!name) return variable.value || variable.computed ? 'Give it a name. {{name}} in a snippet is how its value gets used' : null;
  if (!isUsableName(name)) return `{{${name}}} will not be filled in: a name can only have ${NAME_RULE}`;
  const first = all.find((v) => v.name === name);
  return first && first.id !== variable.id ? `There is already a variable called “${name}”, and only the first one is used` : null;
}
