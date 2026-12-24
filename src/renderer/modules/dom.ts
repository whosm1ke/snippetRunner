// dom.ts — the elements index.html itself contains and code outside React
// needs. Everything else on screen is rendered by React and is not looked up
// here: at the time this module runs it doesn't exist yet.
function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export const dom = {
  appShell: byId('appShell'),
  home: byId('home'),

  searchInput: byId<HTMLInputElement>('searchInput'),
  clearSearchBtn: byId('clearSearchBtn'),
  selectModeBtn: byId('selectModeBtn'),
  addBtn: byId('addBtn'),
  groupViewBtn: byId('groupViewBtn'),

  batchBar: byId('batchBar'),
  batchCount: byId('batchCount'),
  batchClearBtn: byId<HTMLButtonElement>('batchClearBtn'),
  batchRunBtn: byId<HTMLButtonElement>('batchRunBtn'),

  // Filled by React (src/legacyMounts.tsx); here for scrolling them and for
  // the attributes of the container itself.
  favoritesBar: byId('favoritesBar'),
  tagFilters: byId('tagFilters'),
  snippetList: byId('snippetList'),
};
