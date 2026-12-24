// CommandPaletteModal.tsx — Ctrl+K: fuzzy-search every snippet (Enter runs
// it, same as clicking Run on its card) plus every other screen/action in
// the app, in one list. The search is lib/search.ts, shared with the main
// list — a command palette is exactly the same "find the right thing fast,
// typos included" problem.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Clock, HeartPulse, History as HistoryIcon, Layers, Plus, Search, Settings as SettingsIcon, Terminal, Waypoints } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { latestResult } from '../../lib/latestResult';
import { StateIcon } from '../shared/StateIcon';
import { quickRunSnippet } from '../../lib/quickRun';
import { Dialog } from '../shared/Dialog';
import { closeAllScreens } from '../../lib/screens';
import { searchLabelled } from '../../lib/search';
import { isAnyScreenOpen } from '../../lib/surfaces';
import { useCommandPaletteStore, closeCommandPalette } from '../../store/useCommandPaletteStore';
import { openModal } from '../../store/useEditorStore';
import { openGroups } from '../../store/useGroupsStore';
import { openPipelines } from '../../store/usePipelinesStore';
import { openHealth } from '../../store/useHealthStore';
import { openScheduleOverview } from '../../store/useScheduleStore';
import { openTerminalHistory } from '../../store/useTerminalHistoryStore';
import { openHistory } from '../../store/useHistoryStore';
import { openSettings } from '../../store/useSettingsStore';
import { state } from '../../../modules/state';

interface PaletteItem {
  id: string;
  icon: ReactNode;
  label: string;
  hint?: string;
  keywords: string;
  run: () => void;
}

function actionItems(): PaletteItem[] {
  const screen = (id: string, icon: ReactNode, label: string, keywords: string, run: () => void, hint = 'screen'): PaletteItem => ({
    id, icon, label, hint, keywords,
    run: () => {
      if (isAnyScreenOpen()) closeAllScreens(); // one at a time, as from the nav bar
      run();
    },
  });
  return [
    { id: 'action-new', icon: <Plus />, label: 'New snippet', hint: 'Ctrl N', keywords: 'new snippet add create', run: () => openModal(null) },
    screen('action-groups', <Layers />, 'Groups', 'open groups saved sets', openGroups),
    screen('action-pipelines', <Waypoints />, 'Pipelines', 'open pipelines branching graph', openPipelines),
    screen('action-schedule', <Clock />, 'Schedule', 'open schedule cron scheduled', openScheduleOverview),
    screen('action-health', <HeartPulse />, 'Problems', 'open problems health issues broken failed', openHealth),
    screen('action-history', <HistoryIcon />, 'History', 'open run history log runs', openHistory, 'Ctrl H'),
    screen('action-terminal-history', <Terminal />, 'Import from terminal history', 'terminal history import powershell bash', openTerminalHistory),
    screen('action-settings', <SettingsIcon />, 'Settings', 'open settings preferences appearance triggers', openSettings),
    screen('action-help', <BookOpen />, 'Help', 'help docs how to guide walkthrough', () => openSettings('help')),
  ];
}

/** How it ended last time, as in the list. */
function SnippetState({ snippet }: { snippet: Snippet }) {
  const { state: latest, label } = latestResult(snippet);
  return <StateIcon state={latest} label={label} />;
}

export function CommandPaletteModal() {
  const { open } = useCommandPaletteStore();
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setHighlighted(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const items: PaletteItem[] = useMemo(() => {
    if (!open) return [];
    const snippetItems: PaletteItem[] = (state.snippets as Snippet[]).map((s) => ({
      id: `snip-${s.id}`,
      icon: s.icon ? <span aria-hidden="true">{s.icon}</span> : <SnippetState snippet={s} />,
      label: s.name || '(untitled)',
      hint: s.tag,
      keywords: `${s.tag} ${s.command}`,
      run: () => quickRunSnippet(s),
    }));
    return [...actionItems(), ...snippetItems];
  }, [open]);

  const results = useMemo(() => searchLabelled(items, query.trim()), [items, query]);

  useEffect(() => {
    setHighlighted(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector('.command-palette-item.highlighted')?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  if (!open) return null;

  function runItem(item: PaletteItem) {
    closeCommandPalette();
    item.run();
  }

  return (
    <Dialog className="command-palette" overlayClassName="modal-overlay command-palette-overlay" label="Command palette" initialFocus=".command-palette-input" onRequestClose={closeCommandPalette}>
        <div className="command-palette-search-row">
          <Search />
          <input
            ref={inputRef}
            type="text"
            className="command-palette-input"
            placeholder="Run a snippet or open a screen"
            aria-label="Run a snippet or open a screen"
            role="combobox"
            aria-expanded="true"
            aria-controls="paletteList"
            aria-activedescendant={results[highlighted] && `palette-${results[highlighted].id}`}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Stops this from ever reaching keyboard.ts's own document-level
              // Escape/shortcut routing: that listener re-checks isXOpen() for
              // every surface once the event bubbles to `document`, by which
              // point Escape/Enter here may have already closed the palette —
              // an Escape that "arrives late" then falls through every other
              // isXOpen() check and ends up hiding the whole launcher window
              // instead of just this palette (confirmed while building this).
              e.stopPropagation();
              if (e.key === 'ArrowDown') { e.preventDefault(); setHighlighted((i) => Math.min(i + 1, results.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlighted((i) => Math.max(i - 1, 0)); }
              else if (e.key === 'Enter') { e.preventDefault(); if (results[highlighted]) runItem(results[highlighted]); }
              else if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
            }}
          />
          <kbd aria-hidden="true">Esc</kbd>
        </div>
        <div className="command-palette-list" id="paletteList" role="listbox" aria-label="Results" ref={listRef}>
          {results.length === 0 ? (
            <div className="command-palette-empty">Nothing matches “{query.trim()}”.</div>
          ) : (
            results.map((item, i) => (
              <button
                type="button"
                key={item.id}
                id={`palette-${item.id}`}
                role="option"
                aria-selected={i === highlighted}
                tabIndex={-1}
                className={'command-palette-item' + (i === highlighted ? ' highlighted' : '')}
                onMouseEnter={() => setHighlighted(i)}
                onClick={() => runItem(item)}
              >
                {item.icon}
                <span className="command-palette-item-label cut">{item.label}</span>
                {item.hint && <span className="command-palette-item-hint cut">{item.hint}</span>}
                {i === highlighted && <kbd aria-hidden="true">↵</kbd>}
              </button>
            ))
          )}
        </div>
    </Dialog>
  );
}
