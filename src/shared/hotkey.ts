// hotkey.ts — whether a shortcut may be used as the global hotkey. It is
// taken from every program in Windows, so a plain "A" would make that letter
// impossible to type anywhere. Pure, so Settings can check it on the spot
// and the main process can refuse it.
const STRONG_MODIFIERS = /^(Control|Ctrl|CommandOrControl|CmdOrCtrl|Alt|AltGr|Option|Super|Meta)$/i;

/** Why `accelerator` (Electron's format, e.g. "Control+Shift+Space") can't be the global hotkey — or null if it can. */
export function hotkeyProblem(accelerator: string): string | null {
  const parts = accelerator.split('+').map((part) => part.trim());
  const key = parts.at(-1) ?? '';
  if (!key || STRONG_MODIFIERS.test(key) || /^Shift$/i.test(key)) return 'Add a key to the shortcut, for example Ctrl+Alt+K.';
  if (/[^\x20-\x7e]/.test(key)) return `"${key}" can't be used in a shortcut. Switch to an English keyboard layout and press the shortcut again.`;
  const hasModifier = parts.slice(0, -1).some((part) => STRONG_MODIFIERS.test(part));
  if (hasModifier || /^F([1-9]|1\d|2[0-4])$/i.test(key)) return null;
  return 'Use Ctrl, Alt or the Windows key in the shortcut: this key alone would stop working in every other program.';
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
