// ThemedSelect.tsx — pick one of a fixed, short list. A native <select>
// opens a list Windows draws, which no stylesheet reaches.
import * as Select from '@radix-ui/react-select';
import { ChevronDown, Check } from 'lucide-react';

interface ThemedSelectOption<T extends string> {
  value: T;
  label: string;
}

interface ThemedSelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ThemedSelectOption<T>[];
  id?: string;
  /** Accessible name, for a select without a <label htmlFor>. */
  label?: string;
}

export function ThemedSelect<T extends string>({ value, onChange, options, id, label }: ThemedSelectProps<T>) {
  return (
    <Select.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <Select.Trigger id={id} aria-label={label} className="field-input select-trigger">
        <Select.Value />
        <Select.Icon asChild><ChevronDown /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        {/* Radix closes the list on Escape but lets the key travel on, and lib/keyboard.ts would then close the whole dialog the list belongs to. */}
        <Select.Content className="select-content" position="popper" sideOffset={4} collisionPadding={6} onEscapeKeyDown={(e) => e.stopPropagation()}>
          <Select.Viewport>
            {options.map((o) => (
              <Select.Item key={o.value} value={o.value} className="select-item">
                <Select.ItemText>{o.label}</Select.ItemText>
                <Select.ItemIndicator className="select-item-indicator"><Check /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
