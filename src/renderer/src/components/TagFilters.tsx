// TagFilters.tsx — the categories, with how many snippets of each there are
// among those the search found. Mounted into index.html's #tagFilters.
import { useEffect } from 'react';
import { useSnippetsVersion } from '../store/useSnippetsVersion';
import { state } from '../../modules/state';
import { dom } from '../../modules/dom';
import { wheelSideways } from '../lib/wheelSideways';
import { refresh } from './Card/SnippetList';

export function TagFilters() {
  useSnippetsVersion();
  useEffect(() => wheelSideways(dom.tagFilters), []);

  const counts = new Map<string, number>();
  for (const s of state.found) {
    const key = s.tag.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  // The active one stays even when the search finds nothing in it: otherwise there would be nothing to switch it off with.
  if (state.activeTag && !counts.has(state.activeTag)) counts.set(state.activeTag, 0);

  function chip(tag: string | null, label: string, count: number) {
    const active = state.activeTag === tag;
    return (
      <button
        type="button"
        key={label}
        className={active ? 'tag-chip active' : 'tag-chip'}
        aria-pressed={active}
        onClick={() => {
          state.activeTag = active ? null : tag;
          refresh();
        }}
      >
        {label} <span className="chip-count">{state.snippetsStatus === 'ready' ? count : ''}</span>
      </button>
    );
  }

  return (
    <>
      {chip(null, 'All', state.found.length)}
      {[...counts.keys()].sort().map((tag) => chip(tag, tag, counts.get(tag)!))}
    </>
  );
}
