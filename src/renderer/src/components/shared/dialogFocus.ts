// dialogFocus.ts — keeps keyboard focus where the user is looking while a
// dialog is open: moves it into the dialog, keeps Tab inside, and puts it
// back afterwards. Without it Tab walks through the cards hidden behind the
// overlay, where Enter runs or deletes a snippet nobody can see.
//
// Dialogs stack (a confirm over an editor), so one document listener serves
// only the topmost. It listens in the capture phase because focus can be
// outside the dialog altogether, e.g. on <body> after a focused row was
// deleted.
import { useEffect, useRef, type RefObject } from 'react';

interface OpenDialog {
  el: HTMLElement;
  onEscape?: () => void;
}

const openDialogs: OpenDialog[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
}

/** Moves focus for a Tab press so it never leaves `container`. */
export function keepTabInside(e: KeyboardEvent, container: HTMLElement): void {
  const items = focusableIn(container);
  const active = document.activeElement;
  const inside = container.contains(active);
  const first = items[0];
  const last = items[items.length - 1];
  const atEdge = e.shiftKey ? active === first || active === container : active === last;
  if (inside && !atEdge && items.length > 0) return;
  e.preventDefault();
  (e.shiftKey ? last : first)?.focus();
}

function onKeyDown(e: KeyboardEvent): void {
  const top = openDialogs[openDialogs.length - 1];
  if (!top) return;
  if (e.key === 'Escape' && top.onEscape) {
    e.preventDefault();
    e.stopPropagation(); // keyboard.ts would otherwise close whatever is underneath too
    top.onEscape();
    return;
  }
  if (e.key !== 'Tab') return;
  const active = document.activeElement as HTMLElement | null;
  // A dropdown or picker opened from the dialog lives outside its DOM (it's
  // portaled to <body>) and looks after its own Tab key.
  const inPopup = active && active !== document.body && !top.el.contains(active) && !active.closest('#appShell, .screen, [role="dialog"], [role="alertdialog"]');
  if (!inPopup) keepTabInside(e, top.el);
}

document.addEventListener('keydown', onKeyDown, true);

function giveFocusBack(opener: Element | null, toSearch: boolean): void {
  const covered = document.querySelector('.screen, .modal-overlay, .drawer-overlay');
  const usable = opener instanceof HTMLElement && opener.isConnected && opener !== document.body;
  // `toSearch` is the launcher habit: closing this dialog over the plain list
  // leaves you ready to type the next search. Over a screen that box is
  // hidden, so focus goes back to the button that opened the dialog.
  if (usable && !(toSearch && !covered)) opener.focus({ preventScroll: true });
  else if (!covered) document.getElementById('searchInput')?.focus();
}

interface DialogFocusOptions {
  /** CSS selector of the field to start in; the dialog itself when omitted. */
  initialFocus?: string;
  returnToSearch?: boolean;
  /**
   * Takes Escape over completely, ahead of lib/keyboard.ts: for a dialog that
   * file doesn't know about, or one that can be on top of a screen it would
   * close first. Not for a dialog with dropdowns in it — they need to see
   * Escape before the dialog does.
   */
  onEscape?: () => void;
}

export function useDialogFocus(ref: RefObject<HTMLElement | null>, { initialFocus, returnToSearch = false, onEscape }: DialogFocusOptions): void {
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opener = document.activeElement;
    const entry: OpenDialog = { el, onEscape: onEscape && (() => escapeRef.current?.()) };
    openDialogs.push(entry);
    const start = initialFocus ? el.querySelector<HTMLElement>(initialFocus) : null;
    if (start) start.focus();
    else if (!el.contains(opener)) el.focus({ preventScroll: true });
    return () => {
      openDialogs.splice(openDialogs.indexOf(entry), 1);
      giveFocusBack(opener, returnToSearch);
    };
    // Once per mount: a dialog is mounted for exactly as long as it's open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
