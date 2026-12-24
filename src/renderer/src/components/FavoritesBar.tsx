// FavoritesBar.tsx — the pinned snippets by name, one click to run. Mounted
// into index.html's #favoritesBar. Running one brings its row into view,
// since that is where its form and output are.
import { useEffect } from 'react';
import { Play, Star } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { runFromCard } from '../lib/cardActions';
import { wheelSideways } from '../lib/wheelSideways';
import { useSnippetsVersion, bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { state } from '../../modules/state';
import { dom } from '../../modules/dom';
import { refresh } from './Card/SnippetList';

function runFromFavorites(snippet: Snippet): void {
  if (!state.filtered.includes(snippet)) {
    state.activeTag = null;
    dom.searchInput.value = '';
    refresh();
  }
  state.selectedIndex = state.filtered.indexOf(snippet);
  bumpSnippetsVersion();
  // The next frame: the list is drawn again only after this handler returns.
  requestAnimationFrame(() => {
    dom.snippetList.querySelector(`.card[data-snippet-id="${CSS.escape(snippet.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  });
  void runFromCard(snippet);
}

export function FavoritesBar() {
  useSnippetsVersion();
  const pinned = state.snippets.filter((s) => s.pinned);

  // Only the children of #favoritesBar are this component's; the element itself is index.html's.
  useEffect(() => {
    dom.favoritesBar.hidden = pinned.length === 0;
  });
  useEffect(() => wheelSideways(dom.favoritesBar), []);

  if (pinned.length === 0) return null;
  return (
    <>
      <span className="favorites-star" role="img" aria-label="Pinned" data-tip="Pinned snippets: click one to run it"><Star fill="currentColor" /></span>
      {pinned.map((snippet) => (
        <button
          type="button"
          key={snippet.id}
          className="favorite-item"
          aria-label={`Run ${snippet.name}`}
          onClick={(e) => { if (e.detail <= 1) runFromFavorites(snippet); /* the second click of a double click isn't a second run */ }}
        >
          <Play fill="currentColor" stroke="none" />
          {snippet.icon && <span aria-hidden="true">{snippet.icon}</span>}
          <span>{snippet.name}</span>
        </button>
      ))}
    </>
  );
}
