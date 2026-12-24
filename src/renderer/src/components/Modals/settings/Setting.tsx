// Setting.tsx — one setting: its name with a short note, and the control for
// it to the right (below it in a narrow window).
import type { ReactNode } from 'react';

interface SettingProps {
  name: string;
  note?: ReactNode;
  /** id of the control, where there is just one the name can stand for. */
  htmlFor?: string;
  children: ReactNode;
}

export function Setting({ name, note, htmlFor, children }: SettingProps) {
  return (
    <div className="setting">
      <div className="setting-name">
        {htmlFor ? <label htmlFor={htmlFor}>{name}</label> : <span>{name}</span>}
        {note && <span className="field-hint">{note}</span>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

/** A setting that is just on or off. */
export function Toggle({ id, checked, onChange, disabled, note, children }: { id: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; note?: string; children: ReactNode }) {
  return (
    <label className="checkbox-row setting-toggle" htmlFor={id}>
      <input type="checkbox" id={id} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}{note && <span className="field-hint">{note}</span>}</span>
    </label>
  );
}
