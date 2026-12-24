// SnippetList.tsx — the list of snippets: loading, empty and unreadable
// states, category headings, drag reordering. Mounted into index.html's
// #snippetList, which is what scrolls.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext } from '@dnd-kit/sortable';
import { Code, Play, Plus, RotateCcw, Search, Terminal, TriangleAlert, X } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { Card } from './Card';
import { CardContextMenu } from './CardContextMenu';
import { EmptyState } from '../shared/EmptyState';
import { useSnippetsVersion, bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { dom } from '../../../modules/dom';
import { state } from '../../../modules/state';
import { clearSearch, refresh } from '../../lib/listView';
import { closeUntouchedForms } from '../../lib/paramForms';
import { closestRow, nextRow } from '../../lib/rowDrag';
import { isReorderable, loadSnippets, moveSnippet } from '../../lib/snippetsStore';
import { openBatchConfig } from '../../store/useBatchStore';
import { openModal } from '../../store/useEditorStore';
import { openTerminalHistory } from '../../store/useTerminalHistoryStore';
import { useUiStore } from '../../store/useUiStore';

function NothingToShow() {
  if (state.snippetsStatus === 'failed') {
    return (
      <EmptyState icon={<TriangleAlert size={26} />} title="Can’t read your snippets right now" text={state.snippetsError}>
        <button type="button" className="btn btn-primary" onClick={() => void loadSnippets()}><RotateCcw /><span>Try again</span></button>
      </EmptyState>
    );
  }
  if (state.snippets.length === 0) {
    return (
      <EmptyState icon={<Code size={26} />} title="You have no snippets yet" text="Save a command you run often, or bring some in from your terminal history.">
        <button type="button" className="btn btn-outline" onClick={() => void openTerminalHistory()}><Terminal /><span>From terminal</span></button>
        <button type="button" className="btn btn-primary" onClick={() => openModal(null)}><Plus /><span>New snippet</span></button>
      </EmptyState>
    );
  }
  const query = dom.searchInput.value.trim();
  const elsewhere = state.found.length;
  if (elsewhere > 0) {
    return (
      <EmptyState
        icon={<Search size={26} />}
        title={`Nothing in “${state.activeTag}” matches “${query}”`}
        text={elsewhere === 1 ? '1 snippet with another tag does.' : `${elsewhere} snippets with other tags do.`}
      >
        <button type="button" className="btn btn-outline" onClick={clearSearch}><X /><span>Clear search</span></button>
        <button type="button" className="btn btn-primary" onClick={() => { state.activeTag = null; dom.searchInput.focus(); refresh(); }}><Search /><span>{elsewhere === 1 ? 'Show it' : 'Show them'}</span></button>
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={<Search size={26} />}
      title={`No snippets match “${query}”`}
      text="Search looks at names, tags, commands, folders and notes. Check the spelling, or save this as a new snippet."
    >
      <button type="button" className="btn btn-outline" onClick={clearSearch}><X /><span>Clear search</span></button>
      <button type="button" className="btn btn-primary" onClick={() => openModal(null)}><Plus /><span>New snippet</span></button>
    </EmptyState>
  );
}

function Loading() {
  return (
    <div className="card-skeletons" role="status" aria-label="Loading snippets">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className={`rail-row${i === 0 ? ' rail-first' : ''}`}>
          <span className="rail-node"><span className="status-dot" /></span>
          <span className="card-skeleton" style={{ width: 60 + ((i * 37) % 80) }} />
          <span className="card-skeleton thin" style={{ width: 90 + ((i * 71) % 240) }} />
        </div>
      ))}
    </div>
  );
}

function GroupHeader({ tag, items }: { tag: string; items: Snippet[] }) {
  return (
    <div className="group-header">
      <strong>{tag}</strong>
      <span className="field-hint">{items.length} snippet{items.length === 1 ? '' : 's'}</span>
      <span className="spacer" />
      <button type="button" className="btn group-run-all" onClick={() => openBatchConfig(items)}><Play fill="currentColor" stroke="none" /><span>Run all</span></button>
    </div>
  );
}

const ROW_HEIGHT = { compact: 32, comfortable: 38, spacious: 46 };
const FIRST_ROWS = 60;

/**
 * How many rows to put on the page. A library can have a thousand snippets
 * and only a dozen fit the window, so the rest is an empty space of the
 * right height until it is scrolled to (or reached with the arrow keys).
 */
function useRowLimit(total: number, selectedIndex: number, listKey: string): number {
  const [limit, setLimit] = useState(FIRST_ROWS);
  const rowHeight = ROW_HEIGHT[useUiStore((s) => s.density)];
  const keyRef = useRef(listKey);
  if (keyRef.current !== listKey) { // another search or filter: start from the top again
    keyRef.current = listKey;
    if (limit !== FIRST_ROWS) setLimit(FIRST_ROWS);
  }
  useLayoutEffect(() => {
    dom.snippetList.scrollTop = 0;
  }, [listKey]);
  useEffect(() => {
    if (limit >= total) return;
    const list = dom.snippetList;
    const grow = () => {
      const needed = Math.ceil((list.scrollTop + list.clientHeight * 2) / rowHeight);
      setLimit((now) => (needed > now ? needed + FIRST_ROWS : now));
    };
    grow();
    list.addEventListener('scroll', grow, { passive: true });
    window.addEventListener('resize', grow);
    return () => {
      list.removeEventListener('scroll', grow);
      window.removeEventListener('resize', grow);
    };
  }, [limit, total, rowHeight]);
  return Math.min(total, Math.max(limit, selectedIndex + 20));
}

/** Selecting a row closes the one that was open. When that one is above, everything moves up — this scrolls along, so the row that was clicked stays under the pointer as far as there is room to scroll. */
function useStayUnderPointer(): (index: number) => void {
  const anchor = useRef<{ index: number; top: number } | null>(null);
  const topOf = (index: number) => dom.snippetList.querySelector(`.card[data-index="${index}"]`)?.getBoundingClientRect().top;
  useLayoutEffect(() => {
    if (!anchor.current) return;
    const top = topOf(anchor.current.index);
    if (top !== undefined) dom.snippetList.scrollTop += top - anchor.current.top;
    anchor.current = null;
  });
  return (index) => {
    const top = topOf(index);
    if (top !== undefined) anchor.current = { index, top };
  };
}

/** While a row is dragged the others keep still and a line shows where it will land: making room for it, as sortable lists usually do, shoves whole outputs up and down. */
const stayInPlace = () => null;

export function SnippetList() {
  useSnippetsVersion(); // re-render on every bump; data is read fresh below

  const filtered = state.filtered;
  const query = dom.searchInput.value;
  const reorderable = isReorderable(query);
  const limit = useRowLimit(filtered.length, state.selectedIndex, `${query}\n${state.activeTag}\n${state.sortMode}\n${state.groupView}`);
  const keepUnderPointer = useStayUnderPointer();
  const openId = filtered[state.selectedIndex]?.id;
  useEffect(() => closeUntouchedForms(openId), [openId]);

  // The small distance keeps an ordinary click on the handle from counting
  // as a drag; the keyboard sensor makes the handle work with the arrows.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: nextRow })
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  function stopDragging() {
    state.dragging = false;
    setActiveId(null);
    setOverId(null);
  }

  if (state.snippetsStatus === 'loading' && state.snippets.length === 0) return <Loading />;
  if (filtered.length === 0) return <NothingToShow />;

  const shown = filtered.slice(0, limit);
  const sortableIds = reorderable ? shown.map((s) => s.id) : [];
  // The order a batch would run in: the library's own, whatever the list shows.
  const picked = state.selectMode ? state.snippets.filter((s) => state.selectedIds.has(s.id)).map((s) => s.id) : [];
  const tagOf = (index: number) => (state.groupView ? filtered[index]?.tag.toLowerCase() : undefined);

  const nodes: ReactNode[] = [];
  shown.forEach((snippet, index) => {
    const startsGroup = index === 0 || tagOf(index) !== tagOf(index - 1);
    if (state.groupView && startsGroup) {
      const tag = tagOf(index)!;
      nodes.push(<GroupHeader key={`group-${tag}`} tag={tag} items={filtered.filter((s) => s.tag.toLowerCase() === tag)} />);
    }
    let dropIndicator: 'before' | 'after' | null = null;
    if (overId === snippet.id && activeId && activeId !== snippet.id) {
      dropIndicator = sortableIds.indexOf(activeId) < index ? 'after' : 'before';
    }
    nodes.push(
      <Card
        key={snippet.id}
        snippet={snippet}
        index={index}
        reorderable={reorderable}
        dropIndicator={dropIndicator}
        selected={index === state.selectedIndex && !state.selectMode}
        first={startsGroup}
        last={index === filtered.length - 1 || tagOf(index) !== tagOf(index + 1)}
        selectMode={state.selectMode}
        batchPosition={picked.indexOf(snippet.id) + 1}
        onSelectForBatch={(id, checked) => {
          if (checked) state.selectedIds.add(id);
          else state.selectedIds.delete(id);
          document.dispatchEvent(new CustomEvent('batch-selection-changed'));
          bumpSnippetsVersion();
        }}
        onSelectCard={(i) => {
          if (state.selectMode) {
            document.querySelector<HTMLInputElement>(`.card[data-index="${i}"] .card-select-checkbox`)?.click();
            return;
          }
          if (i === state.selectedIndex) return;
          keepUnderPointer(i);
          state.selectedIndex = i;
          bumpSnippetsVersion();
        }}
      />
    );
  });

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestRow}
      onDragStart={(e: DragStartEvent) => {
        state.dragging = true;
        setActiveId(String(e.active.id));
      }}
      onDragOver={(e: DragOverEvent) => setOverId(e.over ? String(e.over.id) : null)}
      onDragCancel={stopDragging}
      onDragEnd={({ active, over }: DragEndEvent) => {
        stopDragging();
        if (over) void moveSnippet(String(active.id), String(over.id));
      }}
    >
      <SortableContext items={sortableIds} strategy={stayInPlace}>
        <CardContextMenu>
          <div className="card-rows" role="list">
            {nodes}
            {limit < filtered.length && <div className="card-rows-rest" style={{ height: `calc(var(--h-row) * ${filtered.length - limit})` }} />}
          </div>
        </CardContextMenu>
      </SortableContext>
    </DndContext>
  );
}
