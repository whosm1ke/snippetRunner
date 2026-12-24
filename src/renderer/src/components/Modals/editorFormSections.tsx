// editorFormSections.tsx — the sections of the snippet editor, top to bottom.
// Each one watches only the fields it draws by, so typing a command doesn't
// redraw the rest of the form.
import { useEffect, useState } from 'react';
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Braces, Plus } from 'lucide-react';
import type { ScheduleConfig, ScheduleType, ShellType, Snippet } from '@shared/types';
import { VALID_SCHEDULE_TYPES, VALID_SHELLS } from '@shared/types';
import { SHELL_LABELS } from '../../lib/utils';
import { wheelSideways } from '../../lib/wheelSideways';
import { FieldError } from '../shared/FieldError';
import { InfoHint } from '../shared/InfoHint';
import { NAME_RULE, unusablePlaceholders } from '../shared/placeholderNames';
import { SnippetPickerField } from '../shared/SnippetPicker';
import { ThemedCombobox } from '../shared/ThemedCombobox';
import { ThemedSelect } from '../shared/ThemedSelect';
import { useSnippetsVersion } from '../../store/useSnippetsVersion';
import { openVariables } from '../../store/useVariablesStore';
import { ICON_PRESETS, state } from '../../../modules/state';
import { formPlaceholders, type FormValues } from './editorForm';
import { FOLDED_SECTIONS, chainNote, checksNote, commandNote, extrasNote, scheduleNote } from './editorFormSummary';
import { Check, Field, RemoveRow, Section, useErrorOf } from './editorFormParts';

type Fold = { open: boolean; onToggle: () => void };

const SHELLS = VALID_SHELLS.map((value) => ({ value, label: SHELL_LABELS[value] }));
const sideways = (row: HTMLDivElement) => wheelSideways(row);

/** Everything a {{placeholder}} can be in. */
function useCommandFields() {
  const { control } = useFormContext<FormValues>();
  const [multiStep, command, steps, env, cwd, stdinEnabled, stdin] = useWatch({ control, name: ['multiStep', 'command', 'steps', 'env', 'cwd', 'stdinEnabled', 'stdin'] });
  return { multiStep, command, steps, env, cwd, stdinEnabled, stdin };
}

export function NameSection({ tags }: { tags: string[] }) {
  const { control, setValue } = useFormContext<FormValues>();
  const [name, icon] = useWatch({ control, name: ['name', 'icon'] });
  const tagError = useErrorOf()('tag');
  return (
    <Section title="Name" filled={name.trim() !== ''} fields={['icon', 'name', 'tag']}>
      <div className="field-row">
        <Field name="icon" id="newIcon" label="Icon" width="field-icon" placeholder="Auto" />
        <Field name="name" id="newName" label="Name" placeholder="e.g. Listening ports" />
        <div className="field-side">
          <label className="field-label" htmlFor="newTag">Tag</label>
          <Controller
            name="tag"
            control={control}
            render={({ field }) => (
              <ThemedCombobox
                id="newTag"
                placeholder="Choose or type"
                value={field.value}
                onChange={field.onChange}
                options={tags.map((t) => ({ value: t, label: t }))}
                emptyLabel="A new tag"
                invalid={Boolean(tagError)}
                describedBy={tagError ? 'newTag-error' : undefined}
              />
            )}
          />
          <FieldError id="newTag" message={tagError} />
        </div>
      </div>
      <div className="icon-presets scroll-x" ref={sideways}>
        {ICON_PRESETS.map((emoji: string) => (
          <button type="button" key={emoji} className="icon-btn" aria-label={`Icon ${emoji}`} aria-pressed={icon === emoji} onClick={() => setValue('icon', emoji)}>
            {emoji}
          </button>
        ))}
      </div>
    </Section>
  );
}

function StepRows() {
  const { control } = useFormContext<FormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'steps' });
  const message = useErrorOf()('steps');
  return (
    <div className="editor-rows">
      {fields.map((row, i) => (
        <div className="field-row step-row" key={row.id}>
          <span className="step-number">{i + 1}</span>
          <Field name={`steps.${i}.value`} id={`step-${i}`} aria-label={`Step ${i + 1}`} mono placeholder={i === 0 ? 'Get-Process {{name}}' : undefined} blamedFor={i === 0 && message ? 'steps-error' : undefined} />
          <RemoveRow label={`Remove step ${i + 1}`} onRemove={() => remove(i)} />
        </div>
      ))}
      <FieldError id="steps" message={message} />
      <div className="field-row step-actions">
        <button type="button" className="btn add-row" onClick={() => append({ value: '' })}><Plus />Add step</button>
        <Check name="stopOnStepError" id="stopOnStepErrorToggle" label="Stop if a step fails" tip="Otherwise the next steps run anyway" />
      </div>
    </div>
  );
}

function FolderField() {
  const { control, getValues, setValue } = useFormContext<FormValues>();
  const remote = useWatch({ control, name: 'shell' }) === 'ssh'; // a folder of the other computer: nothing here can show it
  const [home, setHome] = useState('');
  useEffect(() => void window.electronAPI.getHomeFolder().then(setHome), []);
  async function browse() {
    const picked = await window.electronAPI.pickRunFolder(getValues('cwd').trim() || undefined);
    if (picked.ok) setValue('cwd', picked.path!, { shouldValidate: true });
  }
  return (
    <Field
      name="cwd"
      id="newCwd"
      label="Folder it runs in"
      mono
      placeholder={remote ? 'the one you log in to' : `${home}, your home folder`}
      button={!remote && <button type="button" className="btn btn-outline" onClick={() => void browse()}>Browse…</button>}
    />
  );
}

export function CommandSection() {
  const { control, setValue } = useFormContext<FormValues>();
  const fields = useCommandFields();
  const { multiStep, command, steps } = fields;
  const text = multiStep ? steps.map((s) => s.value).join('\n') : command;
  const unusable = unusablePlaceholders(text);
  useSnippetsVersion(); // a variable was added or changed
  const asks = formPlaceholders(fields).length > 0;
  return (
    <Section
      title={multiStep ? 'Steps' : 'Command'}
      note={commandNote(fields, state.variables)}
      filled={text.trim() !== ''}
      fields={[multiStep ? 'steps' : 'command', 'cwd']}
      control={asks && <button type="button" className="btn" data-tip="Save a value under this name, and it is filled in by itself" onClick={() => void openVariables()}><Braces /><span>Variables…</span></button>}
    >
      {multiStep ? <StepRows /> : <Field name="command" id="newCommand" aria-label="Command" mono rows={2} placeholder="Test-NetConnection {{host}}" />}
      {unusable.length > 0 && (
        <p className="field-hint">
          {unusable.map((n) => `{{${n}}}`).join(', ')} will not be filled in: a placeholder name can only have {NAME_RULE}.
        </p>
      )}
      <div className="field-row">
        <FolderField />
        <div className="field-side">
          <label className="field-label" htmlFor="newShell">Shell</label>
          <Controller
            name="shell"
            control={control}
            render={({ field }) => (
              <ThemedSelect<ShellType>
                id="newShell"
                value={field.value}
                options={SHELLS}
                onChange={(value) => {
                  field.onChange(value);
                  if (value !== 'powershell') setValue('elevated', false);
                }}
              />
            )}
          />
        </div>
      </div>
    </Section>
  );
}

export function ServerSection() {
  const { control } = useFormContext<FormValues>();
  const host = useWatch({ control, name: 'sshHost' });
  return (
    <Section title="Server" note="Uses the SSH client built into Windows" filled={host.trim() !== ''} fields={['sshHost', 'sshPort', 'sshUsername', 'sshIdentityFile']}>
      <div className="field-row">
        <Field name="sshHost" id="sshHost" label="Host" placeholder="example.com" />
        <Field name="sshPort" id="sshPort" label="Port" width="field-port" type="number" placeholder="22" />
        <Field name="sshUsername" id="sshUsername" label="User" width="field-side" placeholder="deploy" />
      </div>
      <Field name="sshIdentityFile" id="sshIdentityFile" label="Key file, optional" mono placeholder="C:\Users\me\.ssh\id_ed25519" />
    </Section>
  );
}

export function RunSection({ isNew }: { isNew: boolean }) {
  const { control, getValues, setValue } = useFormContext<FormValues>();
  const [multiStep, background, elevated, shell] = useWatch({ control, name: ['multiStep', 'background', 'elevated', 'shell'] });
  return (
    <Section title="How it runs" filled={!isNew || multiStep || background || elevated} fields={[]}>
      <div className="editor-checks">
        <Check name="background" id="backgroundToggle" label="Run in the background" hint={multiStep ? 'one command only' : 'for servers: Start and Stop'} disabled={multiStep} onChange={(on) => { if (!on) setValue('autoRestart', false); }} />
        <Check name="autoRestart" id="autoRestartToggle" label="Restart if it crashes" hint="up to 5 times" disabled={!background} />
        <Check
          name="multiStep"
          id="multiStepToggle"
          label="Several steps"
          hint="one snippet made of several commands"
          onChange={(on) => {
            if (!on) return;
            if (getValues('steps').length === 0) setValue('steps', [{ value: '' }, { value: '' }]);
            setValue('background', false);
            setValue('autoRestart', false);
          }}
        />
        <Check name="elevated" id="newElevated" label="Run as administrator" hint="PowerShell only" tip={shell === 'powershell' ? 'Windows asks for your permission on every run' : undefined} disabled={shell !== 'powershell'} />
      </div>
    </Section>
  );
}

export function ChecksSection({ fold }: { fold: Fold }) {
  const { control } = useFormContext<FormValues>();
  const [expectExitCode, expectOutput, captures] = useWatch({ control, name: ['expectExitCode', 'expectOutput', 'captures'] });
  const { fields, append, remove } = useFieldArray({ control, name: 'captures' });
  const message = useErrorOf()('captures');
  const note = checksNote({ expectExitCode, expectOutput, captures });
  return (
    <Section title="Check the result, save a value from it" note={fold.open ? null : note ?? 'Not set'} filled={note !== null} fields={FOLDED_SECTIONS.checks} fold={fold}>
      <div className="field-row">
        <Field name="expectExitCode" id="expectExitCode" label="Expected exit code" width="field-code" type="number" placeholder="e.g. 0" />
        <Field name="expectOutput" id="expectOutput" label="Output must contain" placeholder="e.g. OK" />
      </div>
      <div className="editor-rows">
        {fields.length > 0 && (
          <div className="field-row row-labels">
            <span className="field-label field-code">Save to variable</span>
            <span className="field-label field">Text to find (regular expression) <InfoHint text="With a group in brackets, only the group is saved: id: (\w+)" /></span>
          </div>
        )}
        {fields.map((row, i) => (
          <div className="field-row" key={row.id}>
            <Field name={`captures.${i}.variable`} id={`capture-variable-${i}`} aria-label={`Value ${i + 1}: save to variable`} width="field-code" placeholder="e.g. id" />
            <Field name={`captures.${i}.pattern`} id={`capture-pattern-${i}`} aria-label={`Value ${i + 1}: text to find (regular expression)`} mono placeholder="id: (\w+)" />
            <RemoveRow label={`Remove value ${i + 1}`} onRemove={() => remove(i)} />
          </div>
        ))}
        <FieldError id="captures" message={message} />
        <button type="button" className="btn add-row" aria-invalid={message ? true : undefined} aria-describedby={message ? 'captures-error' : undefined} onClick={() => append({ variable: '', pattern: '' })}>
          <Plus />{fields.length > 0 ? 'Add value' : 'Save a value from the output'}
        </button>
      </div>
    </Section>
  );
}

export function ChainSection({ fold, others }: { fold: Fold; others: Snippet[] }) {
  const { control } = useFormContext<FormValues>();
  const [before, after] = useWatch({ control, name: ['runBeforeId', 'runAfterId'] });
  const errorOf = useErrorOf();
  const nameOf = (id: string) => others.find((s) => s.id === id)?.name;
  const note = chainNote(nameOf(before), nameOf(after));
  const picker = (name: 'runBeforeId' | 'runAfterId', label: string) => (
    <div className="field">
      <span className="field-label">{label}</span>
      <Controller
        name={name}
        control={control}
        render={({ field }) => <SnippetPickerField value={field.value} onChange={field.onChange} snippets={others} label={label} placeholder="Not set" emptyLabel="No other snippets yet" clearable invalid={Boolean(errorOf(name))} describedBy={`${name}-error`} />}
      />
    </div>
  );
  return (
    <Section title="Run another snippet first or next" note={fold.open ? null : note ?? 'Not set'} filled={note !== null} fields={FOLDED_SECTIONS.chain} fold={fold}>
      <div className="field-row">
        {picker('runBeforeId', 'Run first')}
        {picker('runAfterId', 'Run next, if this succeeds')}
      </div>
      <FieldError id="runBeforeId" message={errorOf('runBeforeId')} />
      <FieldError id="runAfterId" message={errorOf('runAfterId')} />
    </Section>
  );
}

/** What each type of schedule is called, and the field it is set in. */
const SCHEDULE_TYPES = {
  interval: { label: 'Every N minutes', name: 'intervalMinutes', id: 'scheduleInterval' },
  daily: { label: 'Daily', name: 'dailyTime', id: 'scheduleDaily' },
  cron: { label: 'Cron', name: 'cronExpr', id: 'scheduleCron' },
} as const satisfies Record<ScheduleType, object>;

export function ScheduleSection({ fold, saved }: { fold: Fold; saved: ScheduleConfig | null }) {
  const { control, setValue } = useFormContext<FormValues>();
  const [scheduleEnabled, scheduleType, intervalMinutes, dailyTime, cronExpr, paramValues] = useWatch({ control, name: ['scheduleEnabled', 'scheduleType', 'intervalMinutes', 'dailyTime', 'cronExpr', 'paramValues'] });
  const errorOf = useErrorOf();
  const when = SCHEDULE_TYPES[scheduleType];
  const names = formPlaceholders(useCommandFields());
  const note = scheduleNote({ scheduleEnabled, scheduleType, intervalMinutes, dailyTime, cronExpr }, saved, !fold.open);
  return (
    <Section
      title="Schedule"
      note={note ?? 'Off'}
      filled={scheduleEnabled}
      fields={FOLDED_SECTIONS.schedule}
      fold={fold}
      control={<Check name="scheduleEnabled" id="scheduleToggle" label="On" aria-label="Schedule: On" onChange={(on) => { if (on && !fold.open) fold.onToggle(); }} />}
    >
      {/* Off, it stays readable: what is set in here is kept for the next time. */}
      <fieldset disabled={!scheduleEnabled} aria-label="When it runs">
        <div className="field-row schedule-when">
          <div className="segmented" id="scheduleTypeSegmented">
            {VALID_SCHEDULE_TYPES.map((t) => (
              <button type="button" key={t} className={scheduleType === t ? 'segmented-btn active' : 'segmented-btn'} aria-pressed={scheduleType === t} onClick={() => setValue('scheduleType', t)}>
                {SCHEDULE_TYPES[t].label}
              </button>
            ))}
          </div>
          {scheduleType === 'interval' && <Field name="intervalMinutes" id={when.id} aria-label="Minutes between runs" width="field-time" type="number" min={1} placeholder="60" errorElsewhere />}
          {scheduleType === 'daily' && <Field name="dailyTime" id={when.id} aria-label="Time of day" width="field-time" type="time" errorElsewhere />}
          {scheduleType === 'cron' && <Field name="cronExpr" id={when.id} aria-label="Cron expression" mono placeholder="*/15 * * * *" errorElsewhere />}
          {scheduleType !== 'cron' && <span className="field-hint">{scheduleType === 'interval' && 'minutes, '}even while the window is hidden</span>}
        </div>
        <FieldError id={when.id} message={errorOf(when.name)} />
        {scheduleType === 'cron' && <p className="field-hint">Minute, hour, day, month, weekday. “*” is any, “*/15” every 15th, “1-5” a range, “1,3” a list. Runs even while the window is hidden.</p>}
        {names.map((name) => {
          const id = `param-${name}`;
          const message = errorOf(`paramValues.${name}`);
          return (
            <div key={name}>
              <label className="field-label" htmlFor={id}>Value for {name} in scheduled runs</label>
              <input
                type="text"
                id={id}
                className="field-input mono"
                aria-invalid={message ? true : undefined}
                aria-describedby={message ? `${id}-error` : undefined}
                autoComplete="off"
                placeholder={`Empty: the variable “${name}”`}
                value={paramValues[name] ?? ''}
                onChange={(e) => setValue('paramValues', { ...paramValues, [name]: e.target.value })}
              />
              <FieldError id={id} message={message} />
            </div>
          );
        })}
        <FieldError id="paramValues" message={errorOf('paramValues')} />
      </fieldset>
    </Section>
  );
}

export function ExtrasSection({ fold }: { fold: Fold }) {
  const { control } = useFormContext<FormValues>();
  const [multiStep, env, stdinEnabled, stdin, notes] = useWatch({ control, name: ['multiStep', 'env', 'stdinEnabled', 'stdin', 'notes'] });
  const { fields, append, remove } = useFieldArray({ control, name: 'env' });
  const message = useErrorOf()('env');
  const note = extrasNote({ multiStep, env, stdinEnabled, stdin, notes });
  return (
    <Section title="Environment variables, input, notes" note={fold.open ? null : note ?? 'Empty'} filled={note !== null} fields={FOLDED_SECTIONS.extras} fold={fold} last>
      <div className="editor-rows">
        {fields.length > 0 && (
          <div className="field-row row-labels">
            <span className="field-label field-key">Variable</span>
            <span className="field-label field">Value</span>
          </div>
        )}
        {fields.map((row, i) => (
          <div className="field-row" key={row.id}>
            <Field name={`env.${i}.key`} id={`env-key-${i}`} aria-label={`Variable ${i + 1} name`} width="field-key" mono placeholder="NAME" />
            <Field name={`env.${i}.value`} id={`env-value-${i}`} aria-label={`Variable ${i + 1} value`} mono />
            <RemoveRow label={`Remove variable ${i + 1}`} onRemove={() => remove(i)} />
          </div>
        ))}
        <FieldError id="env" message={message} />
        <button type="button" className="btn add-row" aria-invalid={message ? true : undefined} aria-describedby={message ? 'env-error' : undefined} onClick={() => append({ key: '', value: '' })}>
          <Plus />{fields.length > 0 ? 'Add variable' : 'Add environment variable'}
        </button>
      </div>
      {/* Single command only: a sequence has no one command to send it to. */}
      {!multiStep && <Check name="stdinEnabled" id="stdinToggle" label="Send text to the command’s input" />}
      {!multiStep && stdinEnabled && <Field name="stdin" id="newStdin" aria-label="Text for the command’s input" mono rows={2} />}
      <Field name="notes" id="newNotes" label="Notes" rows={2} />
    </Section>
  );
}
