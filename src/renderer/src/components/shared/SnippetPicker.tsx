// SnippetPicker.tsx — picking out of many by name: a search box, the tags as
// tabs, and the list. The same everywhere a snippet (or a pipeline, or a step)
// has to be chosen, in three shapes:
// - SnippetPickerField: a field of a form that shows the current choice and
//   opens the menu.
// - SnippetPickerMenu: the menu alone, for a caller with its own button.
// - SnippetMultiPickerList: the list as a part of the form, with checkboxes,
//   for choosing several.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { lastRunOf } from '../../lib/lastRuns';
import { STATUS_VIEW, showsProcess } from '../../lib/processEngine';
import { wheelSideways } from '../../lib/wheelSideways';
import { state } from '../../../modules/state';
import { keepTabInside } from './dialogFocus';
import { IconButton } from './IconButton';
import { StateIcon, type RunState } from './StateIcon';

export interface PickerItem {
  id: string;
  label: ReactNode;
  /** Items with different tags can be filtered by them. */
  tag?: string;
  /** What the search box looks in, lowercase. */
  filterText: string;
  /** How its latest run ended, for something that can be run. */
  state?: RunState;
}

export interface SnippetPickerState {
  anchor: DOMRect;
  items: PickerItem[];
  emptyLabel: string;
  onPick: (id: string) => void;
  /** The one chosen now. */
  currentId?: string;
  /** What the search box asks for, if not a snippet. */
  searchLabel?: string;
}

const FIND_SNIPPET = 'Find a snippet';

/** The icon this snippet has in the list. */
function runStateOf(snippet: Snippet): RunState {
  const process = showsProcess(snippet) ? state.runningProcesses[snippet.id] : undefined;
  if (process && process.status !== 'idle') return STATUS_VIEW[process.status].state;
  const run = state.runs[snippet.id];
  if (run) return run.status;
  const last = lastRunOf(snippet);
  return last ? (last.ok ? 'ok' : 'error') : 'idle';
}

export function snippetPickerItems(snippets: Snippet[]): PickerItem[] {
  return snippets.map((s) => ({
    id: s.id,
    label: s.icon ? `${s.icon} ${s.name}` : s.name,
    tag: s.tag,
    filterText: `${s.name} ${s.tag} ${s.command}`.toLowerCase(),
    state: runStateOf(s),
  }));
}

function useFilter(items: PickerItem[], onChange?: () => void) {
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const tags = Array.from(new Set(items.map((i) => i.tag).filter((t): t is string => Boolean(t)))).sort((a, b) => a.localeCompare(b));
  const q = query.trim().toLowerCase();
  return {
    query,
    activeTag,
    tags,
    visible: items.filter((item) => (!activeTag || item.tag === activeTag) && (!q || item.filterText.includes(q))),
    search: (text: string) => { setQuery(text); onChange?.(); },
    pickTag: (tag: string | null) => { setActiveTag(tag); onChange?.(); },
  };
}

const sideways = (row: HTMLDivElement) => wheelSideways(row);

function TagTabs({ tags, activeTag, pickTag }: ReturnType<typeof useFilter>) {
  if (tags.length < 2) return null;
  return (
    // A click here leaves the cursor in the search box.
    <div className="picker-tags scroll-x" ref={sideways} onMouseDown={(e) => e.preventDefault()}>
      {[null, ...tags].map((tag) => (
        <button type="button" key={tag ?? ''} className={tag === activeTag ? 'tag-chip active' : 'tag-chip'} aria-pressed={tag === activeTag} onClick={() => pickTag(tag === activeTag ? null : tag)}>
          {tag ?? 'All'}
        </button>
      ))}
    </div>
  );
}

export function SnippetPickerMenu({ picker, onClose }: { picker: SnippetPickerState; onClose: () => void }) {
  const { items, currentId, searchLabel = FIND_SNIPPET } = picker;
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef(document.activeElement);
  const listId = useId();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // What Enter picks. The focus itself stays in the search box.
  const [highlighted, setHighlighted] = useState(() => Math.max(0, items.findIndex((i) => i.id === currentId)));
  const filter = useFilter(items, () => setHighlighted(0));
  const { query, activeTag, visible } = filter;

  // Again on every change of the list: it can get a lot shorter or longer.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    setPos({
      left: Math.max(6, Math.min(picker.anchor.left, window.innerWidth - width - 6)),
      top: Math.max(6, Math.min(picker.anchor.bottom + 4, window.innerHeight - height - 6)),
    });
  }, [picker, query, activeTag]);

  const showItem = (i: number) => listRef.current?.children[i]?.scrollIntoView({ block: 'nearest' });

  // Not autoFocus: the menu is hidden until it has its place, and a hidden
  // element can't take the focus. It has to end up in here even with nothing
  // to search, or Escape would go to the dialog behind.
  const placed = pos !== null;
  useEffect(() => {
    if (!placed) return;
    (searchRef.current ?? menuRef.current)?.focus({ preventScroll: true });
    showItem(highlighted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed]);

  useEffect(() => {
    // The opener is left alone: it decides itself what a second click on it means.
    const onMouseDown = (e: MouseEvent) => {
      const at = e.target as Node;
      if (!menuRef.current?.contains(at) && !openerRef.current?.contains(at)) onClose();
    };
    document.addEventListener('mousedown', onMouseDown, true);
    return () => document.removeEventListener('mousedown', onMouseDown, true);
  }, [onClose]);

  function closeAndReturnFocus() {
    onClose();
    if (openerRef.current instanceof HTMLElement && openerRef.current.isConnected) openerRef.current.focus({ preventScroll: true });
  }

  function pick(id: string) {
    picker.onPick(id);
    closeAndReturnFocus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    e.stopPropagation(); // the dialog or screen behind must not close, too (lib/keyboard.ts)
    if (e.key === 'Escape') closeAndReturnFocus();
    else if (e.key === 'Tab') keepTabInside(e.nativeEvent, e.currentTarget);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && visible.length > 0) {
      e.preventDefault();
      searchRef.current?.focus();
      const next = (highlighted + (e.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
      setHighlighted(next);
      showItem(next);
    } else if (e.key === 'Enter' && e.target === searchRef.current && visible[highlighted]) { // on a tag, Enter presses the tag
      e.preventDefault();
      pick(visible[highlighted].id);
    }
  }

  // In <body>: placed by window coordinates, which a dialog with a transform
  // of its own (its opening animation) would shift.
  return createPortal(
    <div ref={menuRef} className="context-menu picker" tabIndex={-1} style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }} onKeyDown={onKeyDown}>
      {items.length > 0 && (
        <input
          ref={searchRef}
          type="text"
          role="combobox"
          className="field-input"
          placeholder={searchLabel}
          aria-label={searchLabel}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={visible[highlighted] ? `${listId}-${highlighted}` : undefined}
          autoComplete="off"
          value={query}
          onChange={(e) => filter.search(e.target.value)}
        />
      )}
      <TagTabs {...filter} />
      {visible.length === 0 ? (
        <p className="picker-empty">{items.length === 0 ? picker.emptyLabel : 'No matches'}</p>
      ) : (
        <div className="picker-list" id={listId} role="listbox" aria-label={searchLabel} ref={listRef}>
          {visible.map((item, i) => (
            <button
              type="button"
              key={item.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={item.id === currentId}
              tabIndex={-1}
              className="context-menu-item"
              data-highlighted={i === highlighted ? '' : undefined}
              onPointerMove={() => setHighlighted(i)}
              onClick={() => pick(item.id)}
            >
              {item.state && <StateIcon state={item.state} size={15} />}
              <span className="picker-item-name cut" data-tip-cut="">{item.label}</span>
              {item.tag && <span className="picker-item-tag cut" data-tip-cut="">{item.tag}</span>}
              {item.id === currentId && <Check />}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}

interface SnippetMultiPickerListProps {
  items: PickerItem[];
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  emptyLabel?: string;
}

export function SnippetMultiPickerList({ items, selectedIds, onToggle, emptyLabel = 'No snippets yet. Add some first.' }: SnippetMultiPickerListProps) {
  const filter = useFilter(items);
  return (
    <div className="picker-inline">
      {items.length > 5 && (
        <input type="text" className="field-input" placeholder={FIND_SNIPPET} aria-label={FIND_SNIPPET} autoComplete="off" value={filter.query} onChange={(e) => filter.search(e.target.value)} />
      )}
      <TagTabs {...filter} />
      {filter.visible.length === 0 ? (
        <p className="picker-empty">{items.length === 0 ? emptyLabel : 'No matches'}</p>
      ) : (
        <div className="picker-list">
          {filter.visible.map((item) => (
            <label className="checkbox-row picker-check" key={item.id}>
              <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => onToggle(item.id)} />
              <span className="picker-item-name cut" data-tip-cut="">{item.label}</span>
              {item.tag && <span className="picker-item-tag cut" data-tip-cut="">{item.tag}</span>}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

interface SnippetPickerFieldProps {
  value: string; // a snippet id, or '' for none picked yet
  onChange: (snippetId: string) => void;
  snippets: Snippet[];
  /** What the picked snippet is for — the button's own text only says which one it is. */
  label: string;
  placeholder?: string;
  emptyLabel?: string;
  /** Offers to clear it, where "none" is a valid choice. */
  clearable?: boolean;
  /** Marks the field as wrong; `describedBy` is the id of the message that says why. */
  invalid?: boolean;
  describedBy?: string;
}

export function SnippetPickerField({ value, onChange, snippets, label, placeholder = 'Choose a snippet', emptyLabel = 'No snippets yet', clearable = false, invalid = false, describedBy }: SnippetPickerFieldProps) {
  const [picker, setPicker] = useState<SnippetPickerState | null>(null);
  const current = snippets.find((s) => s.id === value);
  const canClear = clearable && current !== undefined;

  return (
    <div className={canClear ? 'snippet-picker-field clearable' : 'snippet-picker-field'}>
      <button
        type="button"
        className="field-input select-trigger snippet-picker-field-btn"
        data-state={picker ? 'open' : undefined}
        aria-label={`${label}: ${current ? current.name : placeholder}`}
        aria-haspopup="listbox"
        aria-expanded={picker !== null}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? describedBy : undefined}
        onClick={(e) => setPicker(picker ? null : { anchor: e.currentTarget.getBoundingClientRect(), items: snippetPickerItems(snippets), emptyLabel, currentId: value, onPick: onChange })}
      >
        <span className={current ? 'snippet-picker-field-value' : 'snippet-picker-field-value field-placeholder'} data-tip-cut="">
          {current ? [current.icon, current.name].filter(Boolean).join(' ') : placeholder}
        </span>
        <ChevronDown />
      </button>
      {canClear && (
        <IconButton label={`${label}: clear`} hint="Clear" className="snippet-picker-field-clear" onClick={() => onChange('')}>
          <X />
        </IconButton>
      )}
      {picker && <SnippetPickerMenu picker={picker} onClose={() => setPicker(null)} />}
    </div>
  );
}
