// NumberField.tsx — a whole number in the inspector. It keeps what is being
// typed until the field is left: correcting it on every key made it
// impossible to clear "5" and type "30", or to type a minus.
import { useState } from 'react';

interface NumberFieldProps {
  id: string;
  label: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}

export function NumberField({ id, label, hint, value, min = -Infinity, max = Infinity, onChange }: NumberFieldProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="number-field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        className="field-input"
        data-tip={hint}
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        value={typed ?? value}
        onChange={(e) => {
          setTyped(e.target.value);
          if (e.target.value !== '') onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value)))));
        }}
        onBlur={() => setTyped(null)}
      />
    </div>
  );
}
