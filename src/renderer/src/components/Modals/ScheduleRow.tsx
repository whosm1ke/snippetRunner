// ScheduleRow.tsx — "Run on a schedule" of a group and of a pipeline: the
// switch, how often, and the one field that kind of schedule needs, all on
// one line. What is wrong with it comes from shared/scheduleForm.ts.
import type { ScheduleType } from '@shared/types';
import type { ScheduleFields } from '../shared/scheduleForm';

const TYPES: { type: ScheduleType; label: string; short: string }[] = [
  { type: 'interval', label: 'Every N minutes', short: 'Minutes' },
  { type: 'daily', label: 'Daily', short: 'Daily' },
  { type: 'cron', label: 'Cron', short: 'Cron' },
];

interface ScheduleRowProps {
  /** Id of the field shown; `${fieldId}-error` is the message under the row. */
  fieldId: string;
  fields: ScheduleFields;
  onChange: (patch: Partial<ScheduleFields>) => void;
  invalid: boolean;
}

export function ScheduleRow({ fieldId, fields, onChange, invalid }: ScheduleRowProps) {
  const { scheduleEnabled, scheduleType, intervalMinutes, dailyTime, cronExpr } = fields;
  const field = { id: fieldId, className: `field-input schedule-${scheduleType}`, 'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? `${fieldId}-error` : undefined };
  return (
    <>
      <label className="checkbox-row">
        <input type="checkbox" checked={scheduleEnabled} onChange={(e) => onChange({ scheduleEnabled: e.target.checked })} />
        <span>Run on a schedule</span>
      </label>
      {scheduleEnabled && (
        <>
          <div className="segmented" role="group" aria-label="How often">
            {TYPES.map(({ type, label, short }) => (
              <button type="button" key={type} className={'segmented-btn' + (scheduleType === type ? ' active' : '')} aria-pressed={scheduleType === type} onClick={() => onChange({ scheduleType: type })}>
                <span className="wide-text">{label}</span>
                <span className="narrow-text">{short}</span>
              </button>
            ))}
          </div>
          {scheduleType === 'interval' && (
            <span className="schedule-minutes">
              <input type="number" {...field} aria-label="Minutes between runs" min={1} value={intervalMinutes} onChange={(e) => onChange({ intervalMinutes: e.target.value })} />
              <span className="field-hint">minutes</span>
            </span>
          )}
          {scheduleType === 'daily' && <input type="time" {...field} aria-label="Time of day" value={dailyTime} onChange={(e) => onChange({ dailyTime: e.target.value })} />}
          {scheduleType === 'cron' && <input type="text" {...field} aria-label="Cron expression" placeholder="*/15 * * * *" autoComplete="off" value={cronExpr} onChange={(e) => onChange({ cronExpr: e.target.value })} />}
        </>
      )}
    </>
  );
}
