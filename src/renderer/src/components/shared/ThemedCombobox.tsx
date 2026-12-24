// ThemedCombobox.tsx — a themed typeahead text input + suggestion dropdown,
// shared by every free-text-with-suggestions field in the app (EditorModal's
// tag input, "Run after this one"/"Run before this one" snippet pickers).
// Replaces the old native <input list="..."> + <datalist> pattern — a
// browser's own datalist popup is entirely unstyled by CSS (no way to theme
// it to match this app's dark UI at all, unlike a native <select>'s arrow
// which at least respects *some* styling), so it looked jarringly
// out-of-place against everything else. Visually matches ThemedSelect's
// `.select-content`/`.select-item` look (border, radius, hover highlight)
// for consistency, but stays a real, freely-typable text input underneath —
// unlike ThemedSelect (@radix-ui/react-select), which only ever picks from
// a fixed option list, every field this is used for tolerates arbitrary
// typed text alongside its suggestions (a brand-new tag; a hand-typed
// snippet name resolved case-insensitively at save time — see
// EditorModal.tsx's resolveSnippetRef).
//
// Not built on @radix-ui/react-popover — Radix has no Combobox primitive as
// of writing, and pulling in Popover for just "a panel anchored directly
// below an input, no viewport-flip needed" would be more dependency than
// this warrants. Positioning is a plain `position: absolute` panel under a
// `position: relative` wrapper (see .combobox* in style.css).
//
// Focus stays in the input the whole time: the arrow keys only move a
// highlight (aria-activedescendant), so Tab goes straight to the next field
// instead of through every suggestion, and leaving the input closes the panel.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ReactNode } from 'react';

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
  const [highlighted, setHighlighted] = useState(-1); // -1: nothing, Enter leaves the typed text alone
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const query = value.trim().toLowerCase();
  const filtered = query ? options.filter((o) => (o.filterText ?? o.value).toLowerCase().includes(query)) : options;
  const showList = open && options.length > 0;
  const optionId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    if (highlighted >= 0) listRef.current?.children[highlighted]?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  function show(isOpen: boolean) {
    setOpen(isOpen);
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
        onBlur={() => show(false)}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          onChange(e.target.value);
          show(true);
        }}
      />
      {showList && (
        // Keeps focus in the input while the mouse is used here — its onBlur would otherwise remove the list before the click lands.
        <div className="combobox-content select-content" onMouseDown={(e) => e.preventDefault()}>
          <div className="combobox-viewport select-viewport no-scrollbar" id={listId} role="listbox" ref={listRef}>
            {filtered.length === 0 ? (
              <div className="combobox-empty">{emptyLabel}</div>
            ) : (
              filtered.map((o, i) => (
                <button
                  type="button"
                  key={o.value}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === highlighted}
                  tabIndex={-1}
                  className={'select-item combobox-item' + (i === highlighted ? ' highlighted' : '')}
                  onClick={() => pick(o)}
                >
                  {o.label}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
