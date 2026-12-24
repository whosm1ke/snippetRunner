// EditorModal.tsx — the Add/Edit snippet modal: every field and every
// sub-widget (steps list, env list, schedule type tabs, icon picker).
// Intentionally the biggest single component in the renderer: one cohesive
// form, splitting it further would just scatter one concern across files.
//
// Built on react-hook-form + zodResolver: its fields are uncontrolled, so
// typing doesn't re-render the whole form. What the fields mean — the form's
// shape, its limits and error messages, and the conversion from and to a
// Snippet — is in editorForm.ts, which can be tested without a UI. What stays
// here is what depends on the rest of the library at save time: whether the
// run-before/run-after links would close a loop.
import { useEffect } from 'react';
import { useForm, useFieldArray, Controller, get, type SubmitHandler } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2 } from 'lucide-react';
import type { ShellType, ScheduleType, Snippet } from '@shared/types';
import { newId, extractPlaceholders } from '../../lib/utils';
import { showToast } from '../../lib/toast';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { ThemedSelect } from '../shared/ThemedSelect';
import { ThemedCombobox } from '../shared/ThemedCombobox';
import { SnippetPickerField } from '../shared/SnippetPicker';
import { FieldError } from '../shared/FieldError';
import { InfoHint } from '../shared/InfoHint';
import { NAME_RULE, unusablePlaceholders } from '../shared/placeholderNames';
import { FormSchema, emptyForm, formFromSnippet, ownChainLoop, snippetFieldsFrom, type FormValues } from './editorForm';
import { useEditorStore, closeModal, closeEditorNow, keepEditing, editorGuard } from '../../store/useEditorStore';
import { state, ICON_PRESETS } from '../../../modules/state';
import { changeSnippets } from '../shared/saveSnippets';
import { useSaveOnce } from '../shared/useSaveOnce';

const SHELL_OPTIONS: { value: ShellType; label: string }[] = [
  { value: 'powershell', label: 'PowerShell' },
  { value: 'cmd', label: 'CMD' },
  { value: 'gitbash', label: 'Git Bash' },
  { value: 'wsl', label: 'WSL' },
  { value: 'node', label: 'Node.js' },
  { value: 'python', label: 'Python' },
  { value: 'ssh', label: 'SSH' },
];

export function EditorModal() {
  const { open, editingId, confirmDiscard } = useEditorStore();
  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    setError,
    getValues,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: emptyForm(), shouldFocusError: false });
  const saveOnce = useSaveOnce();
  const stepsArray = useFieldArray({ control, name: 'steps' });
  const envArray = useFieldArray({ control, name: 'env' });
  const capturesArray = useFieldArray({ control, name: 'captures' });

  const snippets = state.snippets as Snippet[];
  const editingSnippet = editingId ? snippets.find((s) => s.id === editingId) : null;
  const candidates = snippets.filter((s) => s.id !== editingId);

  useEffect(() => {
    if (!open) return;
    reset(editingSnippet ? formFromSnippet(editingSnippet, candidates) : emptyForm());
    // Compared on demand rather than through formState.isDirty: subscribing to
    // that would re-render this whole form on every keystroke.
    const untouched = JSON.stringify(getValues());
    const unwatch = editorGuard.watch(() => JSON.stringify(getValues()) !== untouched);
    return unwatch;
    // Only reset when the modal transitions open/closed or which snippet is
    // being edited changes — not on every candidates/editingSnippet
    // recompute (those are derived fresh every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingId]);

  if (!open) return null;

  const tags = Array.from(new Set(snippets.map((s) => s.tag))).sort();

  const multiStep = watch('multiStep');
  const shell = watch('shell');
  const background = watch('background');
  const stdinEnabled = watch('stdinEnabled');
  const scheduleEnabled = watch('scheduleEnabled');
  const scheduleType = watch('scheduleType');
  const watchedCommand = watch('command');
  const watchedSteps = watch('steps');
  const paramValues = watch('paramValues');
  // Union of both, regardless of the multiStep toggle's current position —
  // simpler than branching on `multiStep` here, and harmless: whichever
  // field isn't actually used at submit time just contributes no names.
  const schedulePlaceholderNames = extractPlaceholders([watchedCommand, ...watchedSteps.map((s) => s.value)].join('\n'));
  // An issue with a whole row list (path ['steps'], not ['steps', i, 'value'])
  // lands under .root: react-hook-form keeps the plain key for per-row errors.
  const errorOf = (path: string): string | undefined => get(errors, path)?.message;
  const errorOfList = (path: string): string | undefined => errorOf(`${path}.root`) ?? errorOf(path);
  // id, look and accessibility state of one input, marked wrong when `path` has an error.
  const field = (id: string, path: string, className = 'field-input') => {
    const message = errorOf(path);
    return { id, className: className + (message ? ' field-invalid' : ''), 'aria-invalid': message ? true : undefined, 'aria-describedby': message ? `${id}-error` : undefined };
  };
  const stepsError = errorOfList('steps');
  const unusedNames = unusablePlaceholders(multiStep ? watchedSteps.map((s) => s.value).join('\n') : watchedCommand);

  const onValid: SubmitHandler<FormValues> = (data) => {
    // Not the `snippets` this was last drawn with — see changeSnippets().
    const snippets = state.snippets as Snippet[];
    const existing = editingId ? snippets.find((s) => s.id === editingId) ?? null : null;
    const id = editingId ?? newId('snip');
    const fields = snippetFieldsFrom(data, existing);
    const { name, runAfterThis, runBefore } = fields;

    // A new snippet is checked too: picking the same one to run before and
    // after it is already a loop.
    const loop = ownChainLoop([...snippets.filter((s) => s.id !== id), { id, runAfterThis, runBefore }], id);
    if (loop) {
      const names = loop.map((step) => (step === id ? name : snippets.find((s) => s.id === step)?.name || step));
      setError(loop[0] === id ? 'runAfterId' : 'runBeforeId', { message: `Not saved: this would run in an endless loop, ${names.join(' → ')}. Pick another snippet or clear this field.` });
      onInvalid();
      return;
    }

    return saveOnce(async () => {
      await changeSnippets((list) =>
        existing
          ? list.map((s) => (s.id === editingId ? { ...s, ...fields } : s))
          : [...list, { id, ...fields, pinned: false, runCount: 0, lastRunAt: null, externalSource: null }]
      );
      // A library sync can remove the snippet while it's open in here.
      if (editingId && !existing) showToast(`"${name}" had been removed meanwhile — saved as a new snippet`);
      closeEditorNow();
    });
  };

  /** Puts the cursor in the first field with an error. Not left to react-hook-form: it knows only plain inputs, not the tag field or an error of a whole row list. */
  function onInvalid() {
    setTimeout(() => document.querySelector<HTMLElement>('.modal [aria-invalid="true"]')?.focus(), 0); // once the errors are drawn
  }

  return (
    <>
      <Dialog labelledBy="modalTitle" className="modal modal-wide" initialFocus="#newName" returnToSearch onRequestClose={closeModal}>
        <h2 id="modalTitle">{editingId ? 'Edit snippet' : 'New snippet'}</h2>
        {editingSnippet?.externalSource && (
          <p className="field-hint">From a subscribed library: the next Sync replaces what you change here. To keep your own version, duplicate the snippet and edit the copy.</p>
        )}

        <div className="field-row">
          <div className="field-col field-col-narrow">
            <label className="field-label" htmlFor="newIcon">Icon</label>
            <input type="text" {...field('newIcon', 'icon', 'field-input icon-input')} placeholder="Auto" {...register('icon')} />
            <FieldError id="newIcon" message={errorOf('icon')} />
          </div>
          <div className="field-col">
            <label className="field-label" htmlFor="newName">Name</label>
            <input type="text" {...field('newName', 'name')} placeholder="e.g. Check listening ports" autoComplete="off" {...register('name')} />
            <FieldError id="newName" message={errorOf('name')} />
          </div>
        </div>
        <div className="icon-picker">
          {ICON_PRESETS.map((emoji: string) => (
            <button type="button" key={emoji} className="icon-picker-btn" onClick={() => setValue('icon', emoji)}>
              {emoji}
            </button>
          ))}
        </div>

        <label className="field-label" htmlFor="newTag">Tag / category</label>
        <Controller
          name="tag"
          control={control}
          render={({ field: input }) => (
            <ThemedCombobox
              id="newTag"
              placeholder="e.g. network"
              value={input.value}
              onChange={input.onChange}
              options={tags.map((t) => ({ value: t, label: t }))}
              emptyLabel="No matching tags — type to create a new one"
              invalid={Boolean(errorOf('tag'))}
              describedBy={errorOf('tag') ? 'newTag-error' : undefined}
            />
          )}
        />
        <FieldError id="newTag" message={errorOf('tag')} />

        <label className="checkbox-row" htmlFor="multiStepToggle">
          <input
            type="checkbox"
            id="multiStepToggle"
            {...register('multiStep', {
              onChange: (e) => {
                const checked = e.target.checked;
                if (checked && stepsArray.fields.length === 0) stepsArray.replace([{ value: '' }, { value: '' }]);
                if (checked) setValue('background', false);
              },
            })}
          />
          <span title="Runs each step in order, shows per-step results">Multi-step sequence</span>
        </label>

        {!multiStep ? (
          <div>
            <label className="field-label" htmlFor="newCommand" title="Use {{name}} for a value you'll fill in before each run">
              Command
            </label>
            <textarea {...field('newCommand', 'command', 'field-textarea')} rows={4} placeholder="Test-NetConnection {{host}}" {...register('command')} />
            <FieldError id="newCommand" message={errorOf('command')} />
          </div>
        ) : (
          <div>
            <label className="field-label">Steps</label>
            <div className="steps-list">
              {stepsArray.fields.map((row, i) => (
                <div key={row.id}>
                  <div className="step-row">
                    <span className="step-row-num">{i + 1}.</span>
                    <input
                      type="text"
                      {...field(`step-${i}`, i === 0 && stepsError ? 'steps.root' : `steps.${i}.value`, 'step-row-input')}
                      aria-label={`Step ${i + 1}`}
                      placeholder="Get-Process {{name}}"
                      {...register(`steps.${i}.value` as const)}
                    />
                    <button type="button" className="step-remove-btn" title="Remove step" onClick={() => stepsArray.remove(i)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <FieldError id={`step-${i}`} message={errorOf(`steps.${i}.value`)} />
                </div>
              ))}
            </div>
            <FieldError id="steps" message={stepsError} />
            <button type="button" className="btn btn-ghost btn-small" onClick={() => stepsArray.append({ value: '' })}>
              + Add step
            </button>
            <label className="checkbox-row" htmlFor="stopOnStepErrorToggle" title="Otherwise every step runs regardless">
              <input type="checkbox" id="stopOnStepErrorToggle" {...register('stopOnStepError')} />
              <span>Stop if a step fails</span>
            </label>
          </div>
        )}

        {unusedNames.length > 0 && (
          <p className="field-hint">
            {unusedNames.map((n) => `{{${n}}}`).join(', ')} will not be filled in: a placeholder name can only have {NAME_RULE}.
          </p>
        )}

        <div className="field-row">
          <div className="field-col">
            <label className="field-label" htmlFor="newCwd" title="Optional">
              Working directory
            </label>
            <input type="text" {...field('newCwd', 'cwd')} placeholder="C:\Projects\my-app" autoComplete="off" {...register('cwd')} />
            <FieldError id="newCwd" message={errorOf('cwd')} />
          </div>
          <div className="field-col field-col-narrow">
            <label className="field-label" htmlFor="newShell">Shell</label>
            <Controller
              name="shell"
              control={control}
              render={({ field: input }) => (
                <ThemedSelect
                  id="newShell"
                  value={input.value}
                  options={SHELL_OPTIONS}
                  onChange={(value) => {
                    input.onChange(value);
                    if (value !== 'powershell') setValue('elevated', false);
                  }}
                />
              )}
            />
          </div>
        </div>

        <label className={'checkbox-row' + (shell !== 'powershell' ? ' disabled' : '')} htmlFor="newElevated" id="elevatedRow" title="PowerShell only — triggers a UAC prompt">
          <input type="checkbox" id="newElevated" disabled={shell !== 'powershell'} {...register('elevated')} />
          <span>Run as Administrator</span>
        </label>

        {shell === 'ssh' && (
          <div className="ssh-fields">
            <div className="field-row">
              <div className="field-col">
                <label className="field-label" htmlFor="sshHost">Host</label>
                <input type="text" {...field('sshHost', 'sshHost')} placeholder="example.com" autoComplete="off" {...register('sshHost')} />
                <FieldError id="sshHost" message={errorOf('sshHost')} />
              </div>
              <div className="field-col field-col-narrow">
                <label className="field-label" htmlFor="sshPort">Port</label>
                <input type="number" {...field('sshPort', 'sshPort')} placeholder="22" {...register('sshPort')} />
                <FieldError id="sshPort" message={errorOf('sshPort')} />
              </div>
            </div>
            <div className="field-row">
              <div className="field-col">
                <label className="field-label" htmlFor="sshUsername">Username</label>
                <input type="text" {...field('sshUsername', 'sshUsername')} placeholder="deploy" autoComplete="off" {...register('sshUsername')} />
                <FieldError id="sshUsername" message={errorOf('sshUsername')} />
              </div>
              <div className="field-col">
                <label className="field-label" htmlFor="sshIdentityFile" title="Optional — falls back to ssh's own default/agent">
                  Identity file
                </label>
                <input type="text" {...field('sshIdentityFile', 'sshIdentityFile')} placeholder="C:\Users\me\.ssh\id_ed25519" autoComplete="off" {...register('sshIdentityFile')} />
                <FieldError id="sshIdentityFile" message={errorOf('sshIdentityFile')} />
              </div>
            </div>
          </div>
        )}

        {!multiStep && (
          <div>
            <label
              className="checkbox-row"
              htmlFor="backgroundToggle"
              title="Start/Stop a long-running process — dev server, docker compose up, tail -f — instead of run-once"
            >
              <input
                type="checkbox"
                id="backgroundToggle"
                {...register('background', { onChange: (e) => { if (!e.target.checked) setValue('autoRestart', false); } })}
              />
              <span>Run as a background process</span>
            </label>
            {background && (
              <label className="checkbox-row" htmlFor="autoRestartToggle" id="autoRestartRow" title="Gives up after 5 restarts in a row">
                <input type="checkbox" id="autoRestartToggle" {...register('autoRestart')} />
                <span>Restart automatically if it crashes</span>
              </label>
            )}
          </div>
        )}

        {/* Single command only, like the background toggle: a sequence has no one command to pipe it to. */}
        {!multiStep && (
          <label className="checkbox-row" htmlFor="stdinToggle" title="Piped into the command as it runs">
            <input type="checkbox" id="stdinToggle" {...register('stdinEnabled')} />
            <span>Provide stdin input</span>
          </label>
        )}
        {!multiStep && stdinEnabled && (
          <div>
            <textarea {...field('newStdin', 'stdin', 'field-textarea')} aria-label="Stdin input" rows={2} placeholder="Text piped to the command's stdin" {...register('stdin')} />
            <FieldError id="newStdin" message={errorOf('stdin')} />
          </div>
        )}

        <label className="field-label" title="Optional, added on top of the normal environment">Environment variables</label>
        <div className="env-list">
          {envArray.fields.map((row, i) => (
            <div key={row.id}>
              <div className="env-row">
                <input type="text" {...field(`env-key-${i}`, `env.${i}.key`, 'field-input env-key-input')} aria-label={`Variable ${i + 1} name`} placeholder="KEY" {...register(`env.${i}.key` as const)} />
                <input type="text" {...field(`env-value-${i}`, `env.${i}.value`, 'field-input env-value-input')} aria-label={`Variable ${i + 1} value`} placeholder="value" {...register(`env.${i}.value` as const)} />
                <button type="button" className="step-remove-btn" title="Remove" onClick={() => envArray.remove(i)}>
                  <Trash2 size={13} />
                </button>
              </div>
              <FieldError id={`env-key-${i}`} message={errorOf(`env.${i}.key`)} />
              <FieldError id={`env-value-${i}`} message={errorOf(`env.${i}.value`)} />
            </div>
          ))}
        </div>
        <FieldError id="env" message={errorOfList('env')} />
        <button type="button" className="btn btn-ghost btn-small" onClick={() => envArray.append({ key: '', value: '' })}>
          + Add variable
        </button>

        <label className="field-label" title="Optional — extracts a value into a global variable after each run">Capture from output</label>
        <div className="env-list">
          {capturesArray.fields.map((row, i) => (
            <div key={row.id}>
              <div className="env-row">
                <input type="text" {...field(`capture-variable-${i}`, `captures.${i}.variable`, 'field-input env-key-input')} aria-label={`Capture ${i + 1} variable`} placeholder="variable name" {...register(`captures.${i}.variable` as const)} />
                <input type="text" {...field(`capture-pattern-${i}`, `captures.${i}.pattern`, 'field-input env-value-input')} aria-label={`Capture ${i + 1} regular expression`} placeholder="regex, e.g. id: (\w+)" {...register(`captures.${i}.pattern` as const)} />
                <button type="button" className="step-remove-btn" title="Remove" onClick={() => capturesArray.remove(i)}>
                  <Trash2 size={13} />
                </button>
              </div>
              <FieldError id={`capture-variable-${i}`} message={errorOf(`captures.${i}.variable`)} />
              <FieldError id={`capture-pattern-${i}`} message={errorOf(`captures.${i}.pattern`)} />
            </div>
          ))}
        </div>
        <FieldError id="captures" message={errorOfList('captures')} />
        <button type="button" className="btn btn-ghost btn-small" onClick={() => capturesArray.append({ variable: '', pattern: '' })}>
          + Add capture
        </button>

        <div className="field-row">
          <div className="field-col">
            <label className="field-label" htmlFor="expectExitCode" title="Optional">
              Expect exit code
            </label>
            <input type="number" {...field('expectExitCode', 'expectExitCode')} placeholder="e.g. 0" {...register('expectExitCode')} />
            <FieldError id="expectExitCode" message={errorOf('expectExitCode')} />
          </div>
          <div className="field-col">
            <label className="field-label" htmlFor="expectOutput" title="Optional">
              Expect output contains
            </label>
            <input type="text" {...field('expectOutput', 'expectOutput')} placeholder="e.g. OK" autoComplete="off" {...register('expectOutput')} />
            <FieldError id="expectOutput" message={errorOf('expectOutput')} />
          </div>
        </div>

        <label className="field-label" title="Auto-runs once this snippet succeeds">
          Run after this one
        </label>
        <Controller
          name="runAfterId"
          control={control}
          render={({ field: input }) => (
            <SnippetPickerField value={input.value} onChange={input.onChange} snippets={candidates} label="Run after this one" placeholder="Not set" emptyLabel="No other snippets yet" clearable invalid={Boolean(errorOf('runAfterId'))} describedBy="runAfterId-error" />
          )}
        />
        <FieldError id="runAfterId" message={errorOf('runAfterId')} />

        <label className="field-label" title="Runs first, every time this snippet runs; skipped if it fails">
          Run before this one
        </label>
        <Controller
          name="runBeforeId"
          control={control}
          render={({ field: input }) => (
            <SnippetPickerField value={input.value} onChange={input.onChange} snippets={candidates} label="Run before this one" placeholder="Not set" emptyLabel="No other snippets yet" clearable invalid={Boolean(errorOf('runBeforeId'))} describedBy="runBeforeId-error" />
          )}
        />
        <FieldError id="runBeforeId" message={errorOf('runBeforeId')} />

        <label className="checkbox-row" htmlFor="scheduleToggle" title="In the background, while the app is running">
          <input type="checkbox" id="scheduleToggle" {...register('scheduleEnabled')} />
          <span>Run on a schedule</span>
        </label>
        {scheduleEnabled && (
          <div>
            <div className="segmented" id="scheduleTypeSegmented">
              {(['interval', 'daily', 'cron'] as ScheduleType[]).map((t) => (
                <button
                  type="button"
                  key={t}
                  className={'segmented-btn' + (scheduleType === t ? ' active' : '')}
                  aria-pressed={scheduleType === t}
                  onClick={() => setValue('scheduleType', t)}
                >
                  {t === 'interval' ? 'Every N minutes' : t === 'daily' ? 'Daily at' : 'Cron'}
                </button>
              ))}
            </div>
            {scheduleType === 'interval' && (
              <div className="schedule-field-row">
                <input type="number" {...field('scheduleInterval', 'intervalMinutes')} aria-label="Minutes between runs" min={1} placeholder="60" {...register('intervalMinutes')} />
                <span className="field-hint">minutes</span>
              </div>
            )}
            {scheduleType === 'daily' && (
              <div className="schedule-field-row">
                <input type="time" {...field('scheduleDaily', 'dailyTime')} aria-label="Time of day" {...register('dailyTime')} />
              </div>
            )}
            {scheduleType === 'cron' && (
              <div className="schedule-field-row">
                <input type="text" {...field('scheduleCron', 'cronExpr')} aria-label="Cron expression" placeholder="*/15 * * * *" {...register('cronExpr')} />
                <p className="field-hint">5 fields: minute hour day-of-month month day-of-week — <code>*</code>, <code>*/n</code>, ranges and lists supported.</p>
              </div>
            )}
            <FieldError id="scheduleInterval" message={scheduleType === 'interval' ? errorOf('intervalMinutes') : undefined} />
            <FieldError id="scheduleDaily" message={scheduleType === 'daily' ? errorOf('dailyTime') : undefined} />
            <FieldError id="scheduleCron" message={scheduleType === 'cron' ? errorOf('cronExpr') : undefined} />
            {schedulePlaceholderNames.length > 0 && (
              <>
                <label className="field-label">
                  Fixed values for this schedule{' '}
                  <InfoHint text="Optional, per-placeholder — checked before falling back to a saved global variable. Leave a value blank to keep using the global variable of the same name." />
                </label>
                <div className="env-list">
                  {schedulePlaceholderNames.map((paramName) => (
                    <div key={paramName}>
                      <div className="env-row">
                        <span className="schedule-param-name">{`{{${paramName}}}`}</span>
                        <input
                          type="text"
                          {...field(`param-${paramName}`, `paramValues.${paramName}`, 'field-input env-value-input')}
                          aria-label={`Fixed value for ${paramName}`}
                          placeholder="uses a global variable if left blank"
                          value={paramValues[paramName] || ''}
                          onChange={(e) => setValue('paramValues', { ...paramValues, [paramName]: e.target.value })}
                        />
                      </div>
                      <FieldError id={`param-${paramName}`} message={errorOf(`paramValues.${paramName}`)} />
                    </div>
                  ))}
                </div>
                <FieldError id="paramValues" message={errorOf('paramValues')} />
              </>
            )}
          </div>
        )}

        <label className="field-label" htmlFor="newNotes" title="Optional — shown expandable on the card">
          Notes
        </label>
        <textarea {...field('newNotes', 'notes', 'field-textarea notes-textarea')} rows={2} placeholder="Why this snippet exists, gotchas, links…" {...register('notes')} />
        <FieldError id="newNotes" message={errorOf('notes')} />

        <div className="modal-actions">
          <button type="button" id="cancelAddBtn" className="btn btn-ghost" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" id="saveAddBtn" className="btn btn-primary" onClick={handleSubmit(onValid, onInvalid)}>
            {editingId ? 'Save changes' : 'Save snippet'}
          </button>
        </div>
      </Dialog>
      {confirmDiscard && <DiscardChangesDialog onDiscard={closeEditorNow} onKeep={keepEditing} />}
    </>
  );
}
