// keyboard.ts — the one global keydown listener: Escape, arrow-key
// selection, and the run/copy/duplicate/pin/quick-run shortcuts.
//
// It only ever acts on what nobody closer to the focus wanted: a key that
// was already handled (`defaultPrevented`), or that belongs to an open menu,
// a focused control or a text field, is left alone. Without that, Enter on
// "Copy command" in a card's menu also ran a snippet.
import { dom } from '../../modules/dom';
import { setSelectMode } from '../../modules/batch';
import { state } from '../../modules/state';
import { runnableTextOf } from './utils';
import { ctrlLetter, digitIndex } from './shortcuts';
import { closeTopSurface, isAnySurfaceOpen, isDialogOpen } from './surfaces';
import { runFromCard } from './cardActions';
import { openModal } from '../store/useEditorStore';
import { openHistory } from '../store/useHistoryStore';
import { openCommandPalette } from '../store/useCommandPaletteStore';
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';
import { scrollToSelected } from './listView';
import { duplicateWithToast } from './snippetCommands';
import { togglePin } from './snippetsStore';

// Every menu, dropdown list and picker, by role — plus this app's own class
// names for the ones that are menus in looks only.
const MENU = '[role="menu"], [role="listbox"], .context-menu, .copy-dropdown, .select-content';
const TEXT_FIELD = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, [contenteditable="true"]';
const CONTROL = `button, a[href], input, textarea, select, summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])`;

let menuWasOpen = false;

function moveSelection(delta: number): void {
  const count = state.filtered.length;
  if (count === 0) return;
  state.selectedIndex = (state.selectedIndex + delta + count) % count;
  bumpSnippetsVersion();
  scrollToSelected();
}

// Before anything reacts to the key: by the time it reaches the listener
// below, a menu that closes itself on Escape is already gone.
window.addEventListener('keydown', () => { menuWasOpen = document.querySelector(MENU) !== null; }, { capture: true });

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing || menuWasOpen || state.dragging) return;

  if (e.key === 'Escape') {
    if (e.repeat || closeTopSurface()) return;
    if (state.selectMode) setSelectMode(false);
    else window.electronAPI.hideWindow();
    return;
  }

  if (ctrlLetter(e) === 'k' && !e.repeat && !isDialogOpen()) { // from a screen, too: the nav bar offers it there
    e.preventDefault();
    openCommandPalette();
    return;
  }

  if (isAnySurfaceOpen()) return; // let that surface own the keyboard

  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    moveSelection(e.key === 'ArrowDown' ? 1 : -1);
    return;
  }

  // No row is open while snippets are being chosen, and none has its number.
  const running = !state.selectMode;

  if (e.repeat) return; // a held key must not run or duplicate something over and over

  const focused = document.activeElement;
  const inSearch = focused === dom.searchInput;
  const inOtherField = !inSearch && Boolean(focused?.matches(TEXT_FIELD));
  const selected = state.filtered[state.selectedIndex];

  if (e.key === 'Enter') {
    // Enter on a focused control presses that control, and nothing else.
    if (running && selected && (inSearch || !focused?.closest(CONTROL))) void runFromCard(selected);
    return;
  }

  const digit = digitIndex(e);
  if (digit !== null && running) {
    const target = state.filtered[digit];
    if (inSearch || inOtherField || focused?.closest('.param-form') || !target) return;
    e.preventDefault();
    void runFromCard(target);
    return;
  }

  switch (ctrlLetter(e)) {
    case 'c':
      // Selected text (part of an output, say) is what the user wants copied.
      if (inSearch || inOtherField || !selected || window.getSelection()?.toString()) return;
      e.preventDefault();
      void window.electronAPI.copyText(runnableTextOf(selected));
      return;
    case 'd':
      if (inSearch || inOtherField || !selected) return;
      e.preventDefault();
      void duplicateWithToast(selected);
      return;
    case 'p':
      if (!selected) return;
      e.preventDefault();
      void togglePin(selected.id);
      return;
    case 'n':
      e.preventDefault();
      openModal(null);
      return;
    case 'h':
      e.preventDefault();
      void openHistory();
      return;
    default:
  }
});
