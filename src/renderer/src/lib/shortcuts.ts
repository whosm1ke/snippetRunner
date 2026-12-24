// shortcuts.ts — which shortcut a key press means, apart from whether it
// applies right now (keyboard.ts decides that).

/** Just the parts of a KeyboardEvent this needs. */
export interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/**
 * The Latin letter of a Ctrl+letter press, lower case, or null for anything
 * else. On a Ukrainian or other non-Latin layout `key` is that layout's
 * letter ("л" on the K key), so the physical key decides; on a Latin layout
 * the letter itself does, wherever AZERTY or Dvorak put it. Ctrl+Alt is
 * AltGr — typing, not a shortcut.
 */
export function ctrlLetter(e: KeyPress): string | null {
  if (!e.ctrlKey || e.altKey || e.metaKey) return null;
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase();
  const physical = /^Key([A-Z])$/.exec(e.code);
  return physical ? physical[1].toLowerCase() : null;
}

/** 0-based card position for a plain 1–9 press, or null. */
export function digitIndex(e: KeyPress): number | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  return /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : null;
}
