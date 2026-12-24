// ParamForm.tsx — the "fill in {{placeholder}} values" form: inline on a
// card before a parameterized snippet runs, and inside the "Values for this
// run" dialog of a batch, group or pipeline.
import { useEffect, useId, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { state } from '../../../modules/state';

interface ParamFormProps {
  names: string[];
  onRun: (values: Record<string, string>) => void;
  onCancel: () => void;
  // Which snippet(s) each name actually belongs to — a batch/group run or a
  // pipeline collects every {{placeholder}} across several snippets into
  // this ONE shared form up front, and without this it's not obvious which
  // field feeds which snippet. Omitted by Card.tsx's own inline per-card
  // form, where that's already obvious (there's only ever one snippet).
  usedBy?: Record<string, string[]>;
  /** What was typed before, if the form can disappear and come back (a card's own — see lib/paramForms.ts). A name without a value here starts from the variable of the same name. */
  initialValues?: Record<string, string>;
  onValuesChange?: (values: Record<string, string>) => void;
  /** Focuses the first field whenever this is true; `onFocused` is told so the request can be cleared. */
  focusRequested?: boolean;
  onFocused?: () => void;
}

export function ParamForm({ names, onRun, onCancel, usedBy, initialValues, onValuesChange, focusRequested = true, onFocused }: ParamFormProps) {
  const formId = useId();
  const variables = state.variables;
  // Only what the user typed. Everything else is looked up below, so names
  // that appear later (the snippet was edited) get their own value too.
  const [typed, setTyped] = useState<Record<string, string>>(initialValues ?? {});
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusRequested) return;
    firstInputRef.current?.focus();
    onFocused?.();
  }, [focusRequested, onFocused]);

  const valueOf = (name: string) => (Object.hasOwn(typed, name) ? typed[name] : variables.find((v) => v.name === name)?.value ?? '');

  function setValue(name: string, value: string) {
    const next = { ...typed, [name]: value };
    setTyped(next);
    onValuesChange?.(next);
  }

  function run() {
    onRun(Object.fromEntries(names.map((name) => [name, valueOf(name)])));
  }

  return (
    <div
      className="param-form"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // Escape means "not now" anywhere in the form, buttons included —
        // it must not reach keyboard.ts, which would hide the window.
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
    >
      {names.map((name, i) => {
        const known = variables.find((v) => v.name === name);
        const owners = usedBy?.[name];
        const id = `${formId}-${i}`;
        return (
          <div className="param-row" key={name}>
            <label className="field-label" htmlFor={id}>
              {name}
              {owners && owners.length > 0 && <span className="param-row-usedby" data-tip={owners.join('\n')}> for {owners.join(', ')}</span>}
            </label>
            <input
              id={id}
              ref={i === 0 ? firstInputRef : undefined}
              aria-describedby={known ? `${id}-from` : undefined}
              type={known?.secret ? 'password' : 'text'}
              className="field-input param-input"
              value={valueOf(name)}
              onChange={(e) => setValue(name, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') return; // the form's own handler, above
                e.stopPropagation(); // never leak into global shortcuts (digits, Ctrl+…)
                if (e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  run();
                }
              }}
            />
            {known && <span className="field-hint" id={`${id}-from`}>{known.secret ? 'Your saved secret' : 'Your saved value'}. Change it here, and it changes for every snippet that uses {name}.</span>}
          </div>
        );
      })}
      <div className="param-actions">
        <button
          type="button"
          className="btn"
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={(e) => {
            e.stopPropagation();
            run();
          }}
        >
          <Play fill="currentColor" stroke="none" />
          <span>Run</span>
          <span className="key" aria-hidden="true">↵</span>
        </button>
      </div>
    </div>
  );
}
