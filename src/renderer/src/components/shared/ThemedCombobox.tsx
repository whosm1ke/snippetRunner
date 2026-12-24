// ThemedCombobox.tsx — a text field that suggests what has been used before
// (a snippet's tag). Anything may be typed; the list only helps. For a fixed
// list there is ThemedSelect.
//
// Focus stays in the input the whole time: the arrow keys only move a
// highlight (aria-activedescendant), so Tab goes straight to the next field
// instead of through every suggestion, and leaving the input closes the panel.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: ReactNode;
  /** Plain-text form of `label`, used for filtering when label is JSX rather than a bare string. Defaults to `value`. */
  filterText?: string;
}

interface ThemedComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  emptyLabel?: string;
  className?: string;
  /** Marks the field as wrong; `describedBy` is the id of the message that says why. */
  invalid?: boolean;
  describedBy?: string;
}

export function ThemedCombobox({ id, value, onChange, options, placeholder, emptyLabel = 'No matches', className, invalid = false, describedBy }: ThemedComboboxProps) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // since the list opened
  const [highlighted, setHighlighted] = useState(-1); // -1: nothing, Enter leaves the typed text alone
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  // Until something is typed the list is whole: a field that already has a
  // value would otherwise offer nothing but that value.
  const query = typed ? value.trim().toLowerCase() : '';
  const filtered = query ? options.filter((o) => (o.filterText ?? o.value).toLowerCase().includes(query)) : options;
  const showList = open && options.length > 0;
  const optionId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    if (highlighted >= 0) listRef.current?.children[highlighted]?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  function show(isOpen: boolean, afterTyping = false) {
    setOpen(isOpen);
    setTyped(afterTyping);
    setHighlighted(-1);
  }

  function pick(option: ComboboxOption) {
    onChange(option.value);
    show(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && showList) {
      e.stopPropagation(); // only the suggestions close, not the form around them (lib/keyboard.ts)
      show(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { show(true); return; }
      if (filtered.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlighted((i) => (i < 0 ? (step > 0 ? 0 : filtered.length - 1) : (i + step + filtered.length) % filtered.length));
    } else if (e.key === 'Enter' && showList && filtered[highlighted]) {
      e.preventDefault();
      pick(filtered[highlighted]);
    }
  }

  return (
    <div className={'combobox' + (className ? ` ${className}` : '')}>
      <input
        type="text"
        id={id}
        className={'field-input' + (invalid ? ' field-invalid' : '')}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && highlighted >= 0 ? optionId(highlighted) : undefined}
        value={value}
        onFocus={() => show(true)}
        onClick={() => { if (!open) show(true); }} // closed with Escape or a choice, the cursor still in here
        onBlur={() => show(false)}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          onChange(e.target.value);
          show(true, true);
        }}
      />
      <ChevronDown />
      {showList && (
        // Keeps focus in the input while the mouse is used here — its onBlur would otherwise remove the list before the click lands.
        <div className="combobox-content" onMouseDown={(e) => e.preventDefault()}>
          <div id={listId} role="listbox" ref={listRef}>
            {filtered.length === 0 ? (
              <div className="combobox-empty">{emptyLabel}</div>
            ) : (
              filtered.map((o, i) => (
                <button
                  type="button"
                  key={o.value}
                  id={optionId(i)}
                  role="option"
                  aria-selected={o.value === value}
                  tabIndex={-1}
                  className={'combobox-item' + (i === highlighted ? ' highlighted' : '')}
                  onClick={() => pick(o)}
                >
                  <span className="cut">{o.label}</span>
                  {o.value === value && <Check />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
