// listView.ts — the snippet list as the user sees it: redrawing it after the
// search or a filter changed, and bringing one snippet into view.
import { dom } from '../../modules/dom';
import { state } from '../../modules/state';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { onGroupsChanged, onSnippetsChanged } from './events';
import { applyFilter } from './snippetsStore';

/** Recomputes state.filtered from the current search text and filters, then redraws. */
export function refresh(): void {
  applyFilter(dom.searchInput.value);
  dom.clearSearchBtn.hidden = dom.searchInput.value === '';
  bumpSnippetsVersion();
}

onSnippetsChanged(refresh);
onGroupsChanged(refresh);

export function clearSearch(): void {
  dom.searchInput.value = '';
  dom.searchInput.focus();
  refresh();
}

export function scrollToSelected(): void {
  // The next frame: only then is the row open, and as tall as it is going to be.
  requestAnimationFrame(() => dom.snippetList.querySelector(`.card[data-index="${state.selectedIndex}"]`)?.scrollIntoView({ block: 'nearest' }));
}

/** Opens the row of a snippet the user has just made. A tag or a search that would hide it is given up: a snippet that is saved and not there looks lost. */
export function showSnippet(id: string): void {
  const position = () => state.filtered.findIndex((s) => s.id === id);
  refresh();
  if (position() < 0) {
    state.activeTag = null;
    refresh();
  }
  if (position() < 0) {
    dom.searchInput.value = '';
    refresh();
  }
  if (position() < 0) return;
  state.selectedIndex = position();
  bumpSnippetsVersion();
  scrollToSelected();
}
