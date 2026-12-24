// VariablesModal.tsx — the global variables manager (name/value pairs that
// pre-fill matching {{placeholder}} forms across every snippet). The list and
// every change to it are useVariablesStore.ts's; this draws the rows.
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Trash2, Link2, RefreshCw } from 'lucide-react';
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
import { nameProblem, tooLongProblem } from '../../store/variableEdits';
import { showToast } from '../../lib/toast';
import { state } from '../../../modules/state';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { FieldError } from '../shared/FieldError';
import { ThemedSelect } from '../shared/ThemedSelect';
import { SnippetPickerField } from '../shared/SnippetPicker';
import { InfoHint } from '../shared/InfoHint';

const REFRESH_MODE_OPTIONS: [ComputedRefreshMode, string][] = [
  ['manual', 'Manual — click Refresh'],
  ['interval', 'Automatically, every…'],
];

/** Keeps its own text while you type: written straight to the variable, an emptied field snapped to 1 and "5" became "15". */
function RefreshIntervalField({ id, minutes }: { id: string; minutes: number }) {
  const [text, setText] = useState(String(minutes));
  const value = Number(text);
  const valid = Number.isInteger(value) && value >= 1;
  return (
    <>
      <div className="schedule-field-row">
        <input
          type="number"
          className={'field-input' + (valid ? '' : ' field-invalid')}
          min={1}
          aria-label="Minutes between refreshes"
          aria-invalid={!valid || undefined}
          aria-describedby={valid ? undefined : `refresh-${id}-error`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const next = Number(e.target.value);
            // Anything else is not saved; the last good number stays in force.
            if (Number.isInteger(next) && next >= 1) typeVariable(id, { computed: { intervalMinutes: next } });
          }}
          onBlur={() => saveTyped()}
        />
        <span className="field-hint">minutes</span>
      </div>
      <FieldError id={`refresh-${id}`} message={valid ? null : `Enter a whole number of minutes, 1 or more. Until then it refreshes every ${minutes}.`} />
    </>
  );
}

function ComputedPanel({ variable }: { variable: Variable }) {
  const [refreshing, setRefreshing] = useState(false);
  const computed = variable.computed;

  async function refreshNow() {
    setRefreshing(true);
    try {
      if (!(await refreshVariable(variable.id))) showToast('Not refreshed: the source snippet failed or was deleted. The old value is kept — run that snippet to see why.', 'error');
    } catch (err) {
      console.error('Refreshing a variable failed:', err);
      showToast('Not refreshed. The old value is kept — run the source snippet to see why.', 'error');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="variable-computed-panel">
      <label className="field-label">Source snippet</label>
      <SnippetPickerField value={computed?.snippetId || ''} onChange={(snippetId) => changeVariable(variable.id, { computed: { snippetId } })} snippets={state.snippets as Snippet[]} label="Source snippet" />
      {computed?.snippetId && (
        <>
          <label className="field-label">Refresh</label>
          <ThemedSelect
            value={computed.refreshMode}
            options={REFRESH_MODE_OPTIONS.map(([value, label]) => ({ value, label }))}
            onChange={(refreshMode) => changeVariable(variable.id, { computed: { refreshMode } })}
            label="When to refresh"
          />
          {computed.refreshMode === 'interval' && <RefreshIntervalField id={variable.id} minutes={computed.intervalMinutes} />}
          <div className="variable-computed-actions">
            <button type="button" className="btn btn-small" disabled={refreshing} onClick={refreshNow}>
              <RefreshCw size={12} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh now'}</span>
            </button>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => changeVariable(variable.id, { computed: null })}>
              Remove link
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function VariableRow({ variable, all }: { variable: Variable; all: Variable[] }) {
  const { id } = variable;
  const nameRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);
  const [computedOpen, setComputedOpen] = useState(Boolean(variable.computed));

  // Both inputs below are deliberately uncontrolled (defaultValue, not
  // value), avoiding a full re-render (and the resulting cursor-position
  // reset) on every keystroke. But it means a change from OUTSIDE — a
  // computed variable's refresh, a captured value — never reaches the
  // already-mounted DOM node, since React only reads `defaultValue` once, on
  // first mount. Re-synced here instead, unless something is being typed
  // here right now: that is newer.
  useEffect(() => {
    const patch = typedPatch(id);
    if (valueRef.current && patch?.value === undefined && valueRef.current.value !== variable.value) valueRef.current.value = variable.value;
    if (nameRef.current && patch?.name === undefined && nameRef.current.value.trim() !== variable.name) nameRef.current.value = variable.name;
  }, [id, variable.name, variable.value]);

  const problem = tooLongProblem(typedPatch(id) ?? {}) ?? nameProblem(variable, all);
  const describedBy = problem ? `variable-${id}-error` : undefined;

  // The message goes under the row, which in the last one is below the edge of the scrolling list.
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (problem && wrapRef.current?.contains(document.activeElement)) wrapRef.current.scrollIntoView({ block: 'nearest' });
  }, [problem]);

  return (
    <div className="variable-row-wrap" ref={wrapRef}>
      <div className="variable-row">
        <input
          ref={nameRef}
          type="text"
          className="variable-name-input"
          placeholder="name"
          aria-label="Variable name"
          aria-describedby={describedBy}
          defaultValue={variable.name}
          onChange={(e) => typeVariable(id, { name: e.target.value.trim() })}
          onBlur={() => saveTyped()}
        />
        <input
          ref={valueRef}
          type={variable.secret ? 'password' : 'text'}
          className="variable-value-input"
          placeholder="value"
          aria-label={variable.name ? `Value of ${variable.name}` : 'Variable value'}
          defaultValue={variable.value}
          title={variable.computed ? "Refreshed automatically — hand-edits last until the next refresh" : undefined}
          onChange={(e) => typeVariable(id, { value: e.target.value })}
          onBlur={() => saveTyped()}
        />
        <button
          type="button"
          className={'variable-secret-btn' + (variable.secret ? ' active' : '')}
          aria-pressed={variable.secret}
          title={
            variable.secret
              ? 'Secret: hidden here and encrypted at rest (Windows DPAPI, tied to this device/account). Click to show it and store it as plain text'
              : 'Hide value in the UI and encrypt it at rest (Windows DPAPI, tied to this device/account)'
          }
          onClick={() => changeVariable(id, { secret: !variable.secret })}
        >
          {variable.secret ? <EyeOff size={12} /> : <Eye size={12} />}
        </button>
        <button
          type="button"
          className={'variable-secret-btn' + (variable.computed ? ' active' : '')}
          aria-expanded={computedOpen}
          title={variable.computed ? 'This value is computed by running a snippet — show or hide its settings' : 'Compute this value by running a snippet, instead of typing it in by hand'}
          onClick={() => setComputedOpen((v) => !v)}
        >
          <Link2 size={12} />
        </button>
        <button type="button" className="variable-remove-btn" title={variable.name ? `Remove variable ${variable.name}` : 'Remove variable'} onClick={() => removeVariable(id)}>
          <Trash2 size={13} />
        </button>
      </div>
      <FieldError id={`variable-${id}`} message={problem} />
      {computedOpen && <ComputedPanel variable={variable} />}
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
      <Dialog labelledBy="variablesTitle" className="modal modal-wide" onRequestClose={closeVariables}>
        <h2 id="variablesTitle">
          Global variables{' '}
          <InfoHint text="Give a value a name once, and it pre-fills any {{name}} placeholder that matches — across every snippet." />
        </h2>
        <div className="variables-list no-scrollbar">
          {unreadable ? (
            <div className="variables-empty">Your variables could not be read: the file is in use by another program or access is denied. Close this and open it again to retry.</div>
          ) : variables.length === 0 ? (
            <div className="variables-empty">
              No variables yet. Add one below — its value will auto-fill any matching {'{{placeholder}}'} across every snippet.
            </div>
          ) : (
            variables.map((v) => <VariableRow key={v.id} variable={v} all={variables} />)
          )}
        </div>
        <div className="modal-actions modal-actions-left">
          <button type="button" className="btn btn-small" disabled={unreadable} onClick={addVariable}>
            + Add variable
          </button>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={closeVariables}>
            Done
          </button>
        </div>
      </Dialog>
      {confirmDiscard && <DiscardChangesDialog onDiscard={closeVariablesNow} onKeep={keepEditingVariables} />}
    </>
  );
}
