// hotkeyCapture.ts — from a key press to an Electron accelerator string and
// back to something readable.
//
// Keys are read by their place on the keyboard (`code`), not by the
// character they type: on a Ukrainian layout Ctrl+Alt+K types "л", which
// Electron can't register at all. The names differ too — the browser says
// ArrowUp, Electron says Up — and "+" separates the parts of an accelerator,
// so it can't be a part itself.

const KEY_NAMES: Record<string, string> = {
  Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  NumpadEnter: 'Enter', NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
};

const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta'];

export interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

function keyName({ key, code }: KeyPress): string | null {
  const letter = /^Key([A-Z])$/.exec(code);
  // A Latin letter is taken as typed, so AZERTY and Dvorak get the key they
  // see; `code` covers every layout that types something else there.
  if (letter) return /^[a-z]$/i.test(key) ? key.toUpperCase() : letter[1];
  const digit = /^(Digit|Numpad)(\d)$/.exec(code);
  if (digit) return digit[1] === 'Digit' ? digit[2] : `num${digit[2]}`;
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  return KEY_NAMES[code] ?? null;
}

export type CapturedKey = { kind: 'waiting' } | { kind: 'refused'; reason: string } | { kind: 'hotkey'; accelerator: string };

export function captureHotkey(press: KeyPress): CapturedKey {
  if (MODIFIER_KEYS.includes(press.key)) return { kind: 'waiting' }; // the rest of the shortcut is still coming
  const key = keyName(press);
  if (!key) return { kind: 'refused', reason: 'That key can\'t be used in a shortcut. Try a letter, a digit or an F-key.' };
  // Shift doesn't count: Shift+A is how a capital A is typed.
  if (!press.ctrlKey && !press.altKey && !press.metaKey && !/^F\d+$/.test(key)) {
    return { kind: 'refused', reason: 'Add Ctrl, Alt or Win, or use an F-key. A key on its own would stop working everywhere else in Windows.' };
  }
  const parts = [press.ctrlKey && 'Control', press.altKey && 'Alt', press.shiftKey && 'Shift', press.metaKey && 'Super', key].filter(Boolean);
  return { kind: 'hotkey', accelerator: parts.join('+') };
}

const LABELS: Record<string, string> = {
  Control: 'Ctrl', Super: 'Win', PageUp: 'Page Up', PageDown: 'Page Down',
  numadd: 'Num +', numsub: 'Num -', nummult: 'Num *', numdiv: 'Num /', numdec: 'Num .',
};

/** 'Control+Shift+Space' -> ['Ctrl', 'Shift', 'Space'], the way Windows programs write them. */
export function hotkeyKeys(accelerator: string): string[] {
  return accelerator
    .split('+')
    .filter(Boolean)
    .map((part) => LABELS[part] ?? part.replace(/^num(\d)$/, 'Num $1'));
}

export function hotkeyLabel(accelerator: string): string {
  return hotkeyKeys(accelerator).join('+');
}
