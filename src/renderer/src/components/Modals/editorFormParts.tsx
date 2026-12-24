// editorFormParts.tsx — what the sections of the snippet editor are built
// from: a section on the rail, a labelled field with its error, a checkbox
// with its hint, and the × that removes a row.
import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { get, useFormContext, type FieldPath } from 'react-hook-form';
import { ChevronDown, X } from 'lucide-react';
import { FieldError } from '../shared/FieldError';
import { IconButton } from '../shared/IconButton';
import { StateIcon } from '../shared/StateIcon';
import type { FormValues } from './editorForm';

type Path = FieldPath<FormValues>;

/** The error of a field, or of the row list a path like `steps` names: react-hook-form files that one under `.root`. */
export function useErrorOf(): (path: string) => string | undefined {
  const { errors } = useFormContext<FormValues>().formState;
  return (path) => get(errors, `${path}.root`)?.message ?? get(errors, path)?.message;
}

/** The first message in what react-hook-form keeps for a field, a row list or a record of fields. */
function firstMessage(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  if ('message' in error && typeof error.message === 'string') return error.message;
  for (const inner of Object.values(error)) {
    const message = firstMessage(inner);
    if (message) return message;
  }
  return undefined;
}

const STATES = { ok: 'Filled in', idle: 'Not filled in', error: 'Has an error' };

interface SectionProps {
  title: string;
  /** Next to the title: what is set in here, or how it is used. */
  note?: string | null;
  filled: boolean;
  /** Paths of the fields in here. */
  fields: string[];
  last?: boolean;
  /** For a section that folds. */
  fold?: { open: boolean; onToggle: () => void };
  /** At the right end of the heading. */
  control?: ReactNode;
  children: ReactNode;
}

export function Section({ title, note, filled, fields, last, fold, control, children }: SectionProps) {
  const bodyId = useId();
  const { errors } = useFormContext<FormValues>().formState;
  const wrong = fields.map((f) => firstMessage(get(errors, f))).find(Boolean);
  const state = wrong ? 'error' : filled ? 'ok' : 'idle';
  const open = fold?.open ?? true;
  // A folded section with an error says what is wrong instead of what is set.
  const message = open ? undefined : wrong;
  const heading = (
    <>
      <span className="editor-section-title">{title}</span>
      {(message || note) && <span className={message ? 'field-error cut' : 'field-hint cut'} data-tip-cut="">{message || note}</span>}
    </>
  );
  return (
    <section className={last ? 'rail-row editor-section rail-last' : 'rail-row editor-section'}>
      <div className="rail-node">
        <StateIcon state={state} label={STATES[state]} />
      </div>
      <div className="rail-main">
        <div className="editor-section-head">
          {fold ? (
            <h3 className="editor-section-fold">
              <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={fold.onToggle}>
                {heading}
                <ChevronDown />
              </button>
            </h3>
          ) : (
            <h3>{heading}</h3>
          )}
          {control}
        </div>
        {open && <div className="editor-section-body" id={bodyId}>{children}</div>}
      </div>
    </section>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'name' | 'onChange'> {
  name: Path;
  id: string;
  /** Without one, `aria-label` has to name the field. */
  label?: ReactNode;
  /** Its width: `field` takes what is left. */
  width?: string;
  mono?: boolean;
  /** Makes it a text area of so many lines. */
  rows?: number;
  /** id of an error that isn't this field's own but has to be fixed here. */
  blamedFor?: string;
  /** Next to the input, as high as it is. */
  button?: ReactNode;
  /** The caller draws the message, where there is more room for it. */
  errorElsewhere?: boolean;
}

export function Field({ name, id, label, width = 'field', mono, rows, blamedFor, button, errorElsewhere, ...input }: FieldProps) {
  const { register } = useFormContext<FormValues>();
  const message = useErrorOf()(name);
  const common = {
    ...input,
    ...register(name),
    id,
    className: mono ? 'field-input mono' : 'field-input',
    'aria-invalid': message || blamedFor ? true : undefined,
    'aria-describedby': message ? `${id}-error` : blamedFor,
    autoComplete: 'off',
  };
  const control = rows ? <textarea {...(common as object)} rows={rows} /> : <input type="text" {...common} />;
  return (
    <div className={width}>
      {label && <label className="field-label" htmlFor={id}>{label}</label>}
      {button ? <div className="field-with-button">{control}{button}</div> : control}
      {!errorElsewhere && <FieldError id={id} message={message} />}
    </div>
  );
}

interface CheckProps {
  name: 'multiStep' | 'stopOnStepError' | 'background' | 'autoRestart' | 'elevated' | 'stdinEnabled' | 'scheduleEnabled';
  id: string;
  label: string;
  hint?: string;
  tip?: string;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
  /** Where the label alone doesn't say what it switches. */
  'aria-label'?: string;
}

export function Check({ name, id, label, hint, tip, disabled, onChange, 'aria-label': ariaLabel }: CheckProps) {
  const { register } = useFormContext<FormValues>();
  return (
    <label className="checkbox-row" data-tip={tip}>
      <input type="checkbox" id={id} disabled={disabled} aria-label={ariaLabel} {...register(name, { onChange: (e) => onChange?.(e.target.checked) })} />
      <span>{label}</span>
      {hint && <span className="field-hint cut">{hint}</span>}
    </label>
  );
}

/** Inside `.editor-rows`, which ends with the `.add-row` button. */
export function RemoveRow({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <IconButton
      label={label}
      className="remove-row"
      onClick={(e) => {
        const add = e.currentTarget.closest('.editor-rows')?.querySelector<HTMLElement>('.add-row');
        onRemove();
        add?.focus(); // the button that had the focus is gone
      }}
    >
      <X />
    </IconButton>
  );
}
