// FavoritesBar.tsx — the pinned snippets' one-click icons. Mounted into
// index.html's existing #favoritesBar element. Running one brings its card
// into view, since that is where its form and output are.
import { useEffect } from 'react';
import type { Snippet } from '@shared/types';
import { snippetIcon, tagColors } from '../lib/utils';
import { runFromCard } from '../lib/cardActions';
import { useSnippetsVersion, bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { state } from '../../modules/state';
import { dom } from '../../modules/dom';
import { refresh } from './Card/SnippetList';

export function FavoritesBar() {
  useSnippetsVersion();

  const snippets = state.snippets as Snippet[];
  const pinned = snippets.filter((s) => s.pinned);

  // This component only owns #favoritesBar's *children* — the container's
  // own `hidden` attribute (present by default in index.html's static
  // markup) has to be toggled separately, same as #emptyState/#snippetCount
  // in SnippetList.tsx.
  useEffect(() => {
    if (dom.favoritesBar) dom.favoritesBar.hidden = pinned.length === 0;
  });

  function runFromFavorites(snippet: Snippet) {
    if (!state.filtered.includes(snippet)) {
      state.activeTag = null;
      dom.searchInput.value = '';
      refresh();
    }
    state.selectedIndex = state.filtered.indexOf(snippet);
    bumpSnippetsVersion();
    // The next frame: the list is drawn again only after this handler returns.
    requestAnimationFrame(() => {
      dom.snippetList.querySelector(`.card[data-snippet-id="${CSS.escape(snippet.id)}"]`)?.scrollIntoView({ block: 'center' });
    });
    void runFromCard(snippet);
  }

  if (pinned.length === 0) return null;

  return (
    <>
      {pinned.map((snippet) => {
        const colors = tagColors(snippet.tag);
        return (
          <button
            type="button"
            key={snippet.id}
            className="favorite-item"
            style={{ background: colors.bg }}
            title={snippet.name}
            onClick={(e) => { if (e.detail <= 1) runFromFavorites(snippet); /* the second click of a double click isn't a second run */ }}
          >
            {snippetIcon(snippet)}
          </button>
        );
      })}
    </>
  );
}
