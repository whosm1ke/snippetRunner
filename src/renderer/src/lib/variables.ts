// variables.ts — writing to the global variables from a run: keeping a
// variable fresh when its placeholder was filled in by hand, storing values
// captured from output, and refreshing computed ones before they are used.
import type { Snippet, Variable } from '@shared/types';
import { newId } from './utils';
import { errorText } from './errors';
import { showToast } from './toast';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { state } from '../../modules/state';

/** Reads the variables from disk. Rejects on failure, and leaves state.variablesLoaded false so nothing gets saved over the file. */
export async function loadVariables(): Promise<void> {
  state.variables = await window.electronAPI.getVariables();
  state.variablesLoaded = true;
}

let writes: Promise<unknown> = Promise.resolve();

/**
 * Applies `change` to a copy of the variables and saves it if `change`
 * returned true. The whole list is saved every time, so writes queue up: two
 * at once (a parallel batch capturing two values) would each save a list
 * without the other's.
 */
function updateVariables(change: (variables: Variable[]) => boolean): Promise<void> {
  const write = writes.then(async () => {
    if (!state.variablesLoaded) await loadVariables();
    const next = structuredClone(state.variables);
    if (!change(next)) return;
    state.variables = await window.electronAPI.saveVariables(next);
    bumpSnippetsVersion(); // an open form or the Variables panel shows the new value
  });
  writes = write.catch(() => {});
  return write;
}

/** Remembers values typed into a run's form for the variables of the same name. Never creates a variable. */
export async function syncVariablesFromValues(values: Record<string, string> | null): Promise<void> {
  if (!values) return;
  try {
    await updateVariables((variables) => {
      let changed = false;
      for (const variable of variables) {
        if (!Object.hasOwn(values, variable.name) || variable.value === values[variable.name]) continue;
        variable.value = values[variable.name];
        changed = true;
      }
      return changed;
    });
  } catch (err) {
    console.error('Could not save variables:', err);
    showToast(`Your variables were not updated: ${errorText(err)}`, 'error');
  }
}

/** Runs `snippet`'s "Capture from output" patterns over what it printed and saves every match into the variable of that name, creating it if needed. A captured value never touches a variable's `secret` flag. Returns the captured values, so later steps of the same run can use them. */
export async function applyCaptures(snippet: Snippet, output: string): Promise<Record<string, string>> {
  if (!snippet.captures || snippet.captures.length === 0) return {};
  try {
    const captured = await window.electronAPI.extractCaptures(snippet.captures, output);
    if (captured.length === 0) return {};
    await updateVariables((variables) => {
      for (const { name, value } of captured) {
        const existing = variables.find((v) => v.name === name);
        if (existing) existing.value = value;
        else variables.push({ id: newId('var'), name, value, secret: false, computed: null });
      }
      return true;
    });
    return Object.fromEntries(captured.map(({ name, value }) => [name, value]));
  } catch (err) {
    console.error('Could not capture from output:', err);
    showToast(`Could not save the values captured from "${snippet.name}": ${errorText(err)}`, 'error');
    return {};
  }
}

/**
 * Refreshes every COMPUTED variable among `names` right now — called just
 * before a run asks for its values, so the form is prefilled with a live
 * value instead of whatever the last manual/interval refresh cached. Names
 * with no matching variable, or one that isn't computed, are left untouched.
 *
 * Refreshed one at a time, not in parallel: `refreshComputedVariable`
 * (main/computedVariables.ts) reads the WHOLE saved variables list, updates
 * one entry, and writes the whole list back — two of these racing on the
 * same file would let the second write clobber the first's fresh value.
 *
 * A refresh that fails keeps the last known value: the form still opens, and
 * the user can see and correct what is in it.
 */
export async function refreshComputedVariablesFor(names: string[]): Promise<void> {
  const toRefresh = names
    .map((name) => state.variables.find((v) => v.name === name))
    .filter((v): v is Variable => Boolean(v && v.computed));
  for (const v of toRefresh) {
    try {
      // eslint-disable-next-line no-await-in-loop
      state.variables = await window.electronAPI.refreshComputedVariable(v.id);
    } catch (err) {
      console.error(`Could not refresh ${v.name}:`, err);
      showToast(`Could not refresh "${v.name}", using its last value: ${errorText(err)}`, 'error');
    }
  }
}
