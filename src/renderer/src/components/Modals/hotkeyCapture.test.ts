import { describe, it, expect } from 'vitest';
import { captureHotkey, type KeyPress } from './hotkeyCapture';
import { hotkeyKeys, hotkeyLabel } from '@shared/hotkey';

const press = (key: string, code: string, mods = ''): KeyPress => ({ key, code, ctrlKey: mods.includes('C'), altKey: mods.includes('A'), shiftKey: mods.includes('S'), metaKey: mods.includes('W') });
const accelerator = (p: KeyPress) => {
  const result = captureHotkey(p);
  return result.kind === 'hotkey' ? result.accelerator : result.kind;
};

describe('captureHotkey', () => {
  it('reads the key, not the character of the layout', () => {
    expect(accelerator(press('k', 'KeyK', 'CA'))).toBe('Control+Alt+K');
    expect(accelerator(press('л', 'KeyK', 'CA'))).toBe('Control+Alt+K'); // Ukrainian
    expect(accelerator(press('ł', 'KeyL', 'CA'))).toBe('Control+Alt+L'); // Polish AltGr
    expect(accelerator(press('a', 'KeyQ', 'C'))).toBe('Control+A'); // French AZERTY
    expect(accelerator(press('!', 'Digit1', 'CS'))).toBe('Control+Shift+1');
  });

  it('uses the names Electron knows', () => {
    expect(accelerator(press('ArrowUp', 'ArrowUp', 'A'))).toBe('Alt+Up');
    expect(accelerator(press('+', 'Equal', 'CS'))).toBe('Control+Shift+=');
    expect(accelerator(press('+', 'NumpadAdd', 'C'))).toBe('Control+numadd');
    expect(accelerator(press('5', 'Numpad5', 'C'))).toBe('Control+num5');
    expect(accelerator(press(' ', 'Space', 'CS'))).toBe('Control+Shift+Space');
    expect(accelerator(press('j', 'KeyJ', 'W'))).toBe('Super+J');
  });

  it('refuses a key that would be taken away from every other program', () => {
    for (const p of [press('a', 'KeyA'), press('A', 'KeyA', 'S'), press(' ', 'Space'), press('Enter', 'Enter'), press('5', 'Numpad5')]) expect(accelerator(p)).toBe('refused');
    expect(accelerator(press('F9', 'F9'))).toBe('F9');
    expect(accelerator(press('F9', 'F9', 'S'))).toBe('Shift+F9');
  });

  it('waits while only modifiers are down and refuses keys it has no name for', () => {
    expect(accelerator(press('Control', 'ControlLeft', 'C'))).toBe('waiting');
    expect(accelerator(press('AltGraph', 'AltRight', 'CA'))).toBe('waiting');
    expect(accelerator(press('CapsLock', 'CapsLock', 'C'))).toBe('refused');
  });
});

describe('hotkeyLabel', () => {
  it('reads like a Windows shortcut', () => {
    expect(hotkeyLabel('Control+Shift+Space')).toBe('Ctrl+Shift+Space');
    expect(hotkeyLabel('Super+num5')).toBe('Win+Num 5');
    expect(hotkeyLabel('Alt+PageUp')).toBe('Alt+Page Up');
    expect(hotkeyKeys('Control+numadd')).toEqual(['Ctrl', 'Num +']);
    expect(hotkeyLabel('')).toBe('');
  });
});
