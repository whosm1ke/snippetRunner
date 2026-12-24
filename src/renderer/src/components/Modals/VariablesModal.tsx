// VariablesModal.tsx — the global variables: names and values that fill in
// the matching {{placeholder}} of every snippet. The list and every change to
// it are useVariablesStore.ts's; this draws the rows.
import { useEffect, useReducer, useRef, useState } from 'react';
import { Braces, Eye, EyeOff, Link2, Plus, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import type { Variable, Snippet, ComputedRefreshMode } from '@shared/types';
import {
  useVariablesStore,
  addVariable,
  changeVariable,
  closeVariables,
  closeVariablesNow,
  keepEditingVariables,
  refreshVariable,
  removeVariable,
  saveTyped,
  shownVariables,
  typeVariable,
  typedPatch,
} from '../../store/useVariablesStore';
import { useSnippetsVersion } from '../../store/useSnippetsVersion';
import { VARIABLE_LIMITS, nameProblem, tooLongProblem } from '../../store/variableEdits';
import { timeAgo } from '../../lib/utils';
import { showToast } from '../../lib/toast';
import { state } from '../../../modules/state';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { EmptyState } from '../shared/EmptyState';
import { FieldError } from '../shared/FieldError';
import { IconButton } from '../shared/IconButton';
import { InfoHint } from '../shared/InfoHint';
import { ThemedSelect } from '../shared/ThemedSelect';
import { SnippetPickerField } from '../shared/SnippetPicker';

const REFRESH_MODES: { value: ComputedRefreshMode; label: string }[] = [
  { value: 'manual', label: 'By hand' },
  { value: 'interval', label: 'Every N minutes' },
];

/** Where the value of a variable comes from, when a snippet's output is it. */
function ComputedPanel({ variable }: { variable: Variable }) {
  const { id, computed } = variable;
  const [refreshing, setRefreshing] = useState(false);
  // Its own text while it is typed: written straight to the variable, an
  // emptied field snapped to 1 and "5" became "15". Anything that isn't a
  // number of minutes is not saved; the last good one stays in force.
  const [minutes, setMinutes] = useState(String(computed?.intervalMinutes ?? 60));
  const validMinutes = Number.isInteger(Number(minutes)) && Number(minutes) >= 1;
  const errorId = `refresh-${id}`;
  const everyN = computed?.refreshMode === 'interval';

  async function refreshNow() {
    setRefreshing(true);
    try {
      if (!(await refreshVariable(id))) showToast('Not refreshed: the snippet failed or was deleted. The old value is kept. Run that snippet to see why.', 'error');
    } catch (err) {
      console.error('Refreshing a variable failed:', err);
      showToast('Not refreshed. The old value is kept. Run the snippet it comes from to see why.', 'error');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="variable-source">
      <div className="variable-source-snippet">
        <span className="field-label">Output of</span>
        <SnippetPickerField value={computed?.snippetId || ''} onChange={(snippetId) => changeVariable(id, { computed: { snippetId } })} snippets={state.snippets as Snippet[]} label="Output of" />
      </div>
      {computed?.snippetId && (
        <>
          <div className="variable-source-refresh">
            <label className="field-label" htmlFor={`refresh-mode-${id}`}>Refresh</label>
            <ThemedSelect id={`refresh-mode-${id}`} value={computed.refreshMode} options={REFRESH_MODES} onChange={(refreshMode) => changeVariable(id, { computed: { refreshMode } })} />
          </div>
          {everyN && (
            <div className="field-port">
              <label className="field-label" htmlFor={errorId}>Minutes</label>
              <input
                type="number"
                id={errorId}
                className="field-input"
                min={1}
                aria-invalid={!validMinutes || undefined}
                aria-describedby={validMinutes ? undefined : `${errorId}-error`}
                value={minutes}
                onChange={(e) => {
                  setMinutes(e.target.value);
                  const next = Number(e.target.value);
                  if (Number.isInteger(next) && next >= 1) typeVariable(id, { computed: { intervalMinutes: next } });
                }}
                onBlur={() => saveTyped()}
              />
            </div>
          )}
          <button type="button" className="btn btn-outline" disabled={refreshing} onClick={refreshNow}>
            <RefreshCw />{refreshing ? 'Refreshing…' : 'Refresh now'}
          </button>
          <button type="button" className="btn" data-tip="Keep the value and stop taking it from the snippet" onClick={() => changeVariable(id, { computed: null })}>Remove link</button>
          <span className="field-hint">{computed.lastRefreshedAt ? `updated ${timeAgo(computed.lastRefreshedAt)}` : 'not refreshed yet'}</span>
          <FieldError id={errorId} message={everyN && !validMinutes ? `Enter a whole number of minutes, 1 or more. Until then it refreshes every ${computed.intervalMinutes}.` : null} />
        </>
      )}
    </div>
  );
}

function VariableRow({ variable, all }: { variable: Variable; all: Variable[] }) {
  const { id, secret, computed } = variable;
  const nameRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [sourceOpen, setSourceOpen] = useState(Boolean(computed));
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // Both inputs are deliberately uncontrolled, so that typing redraws
  // nothing. But then a change from outside — a refresh, a value saved by a
  // run — never reaches them, since React reads `defaultValue` only once. It
  // is put in here, unless something is being typed right now: that is newer.
  useEffect(() => {
    const patch = typedPatch(id);
    if (valueRef.current && patch?.value === undefined && valueRef.current.value !== variable.value) valueRef.current.value = variable.value;
    if (nameRef.current && patch?.name === undefined && nameRef.current.value.trim() !== variable.name) nameRef.current.value = variable.name;
  }, [id, variable.name, variable.value]);

  // A row that has just been added is the one to type into.
  const blank = !variable.name && !variable.value && !computed;
  useEffect(() => {
    if (blank) nameRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = typedPatch(id) ?? {};
  const tooLong = tooLongProblem(patch);
  const valueWrong = tooLong !== null && (patch.name ?? '').length <= VARIABLE_LIMITS.name;
  // With what is being typed: a warning that stays after its cause is gone reads as another one.
  const problem = tooLong ?? nameProblem({ ...variable, name: patch.name ?? variable.name, value: patch.value ?? variable.value }, all);
  const describedBy = problem ? `variable-${id}-error` : undefined;

  // The message goes under the row, which in the last one is below the edge of the scrolling list.
  useEffect(() => {
    if (problem && rowRef.current?.contains(document.activeElement)) rowRef.current.scrollIntoView({ block: 'nearest' });
  }, [problem]);

  return (
    <div className="variable-row-wrap" ref={rowRef}>
      <div className="variable-row">
        <input
          ref={nameRef}
          type="text"
          className="field-input mono variable-name-input"
          placeholder="name"
          aria-label="Name"
          aria-invalid={(problem && !valueWrong) || undefined}
          aria-describedby={valueWrong ? undefined : describedBy}
          autoComplete="off"
          defaultValue={variable.name}
          onChange={(e) => {
            typeVariable(id, { name: e.target.value.trim() });
            if (problem) redraw();
          }}
          onBlur={() => saveTyped()}
        />
        <input
          ref={valueRef}
          type={secret ? 'password' : 'text'}
          className={computed ? 'field-input mono variable-value-input from-snippet' : 'field-input mono variable-value-input'}
          placeholder="value"
          aria-label={variable.name ? `Value of ${variable.name}` : 'Value'}
          aria-invalid={valueWrong || undefined}
          aria-describedby={valueWrong ? describedBy : undefined}
          autoComplete="off"
          defaultValue={variable.value}
          data-tip={computed ? 'Taken from a snippet: what you type here lasts until the next refresh' : undefined}
          onChange={(e) => typeVariable(id, { value: e.target.value })}
          onBlur={() => saveTyped()}
        />
        <IconButton
          label="Secret"
          hint={secret ? 'Secret: hidden here and encrypted on disk, for this Windows account only. Press to show it and store it as plain text' : 'Make it a secret: hidden here and encrypted on disk, for this Windows account only'}
          aria-pressed={secret}
          onClick={() => changeVariable(id, { secret: !secret })}
        >
          {secret ? <EyeOff /> : <Eye />}
        </IconButton>
        <IconButton
          label="Take from a snippet"
          hint={computed ? 'The value is the output of a snippet. Show or hide which' : 'Take the value from the output of a snippet'}
          className={computed ? 'on' : undefined}
          aria-expanded={sourceOpen}
          onClick={() => setSourceOpen((v) => !v)}
        >
          <Link2 />
        </IconButton>
        <IconButton label={variable.name ? `Delete ${variable.name}` : 'Delete'} className="icon-btn-danger" onClick={() => removeVariable(id)}><Trash2 /></IconButton>
      </div>
      <FieldError id={`variable-${id}`} message={problem} />
      {sourceOpen && <ComputedPanel variable={variable} />}
    </div>
  );
}

export function VariablesModal() {
  useSnippetsVersion();
  const { open, confirmDiscard, unreadable } = useVariablesStore();
  if (!open) return null;

  const variables = shownVariables();

  return (
    <>
      <Dialog labelledBy="variablesTitle" className="modal modal-framed modal-variables" onRequestClose={closeVariables}>
        <div className="modal-title-row">
          <h2 id="variablesTitle">Variables</h2>
          <InfoHint text="Give a value a name once, and it fills in every {{name}} like it, in every snippet." />
          <span className="field-hint">Saved as you type</span>
        </div>
        {unreadable ? (
          <EmptyState icon={<TriangleAlert size={26} />} title="Can’t read your variables right now" text="The file is in use by another program or access to it is denied. Close this and open it again to retry." />
        ) : variables.length === 0 ? (
          <EmptyState icon={<Braces size={26} />} title="No variables yet" text="Give a value a name once, and it fills in every {{name}} like it, in every snippet." />
        ) : (
          <div className="modal-scroll">
            {variables.map((v) => <VariableRow key={v.id} variable={v} all={variables} />)}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn add-row" disabled={unreadable} onClick={addVariable}><Plus />Add variable</button>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={closeVariables}>Done</button>
        </div>
      </Dialog>
      {confirmDiscard && <DiscardChangesDialog text="A name or a value is too long to be saved." onDiscard={closeVariablesNow} onKeep={keepEditingVariables} />}
    </>
  );
}
