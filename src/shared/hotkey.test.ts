import { describe, expect, it } from 'vitest';
import { hotkeyProblem } from './hotkey';

describe('hotkeyProblem', () => {
  it('accepts combinations with Ctrl, Alt or the Windows key, and function keys', () => {
    for (const ok of ['Control+Shift+Space', 'Alt+Space', 'Control+Alt+K', 'Super+J', 'F9', 'Shift+F13']) expect(hotkeyProblem(ok)).toBeNull();
  });

  it('refuses keys people type with, modifiers alone, and letters Electron does not know', () => {
    expect(hotkeyProblem('A')).toMatch(/Use Ctrl, Alt/);
    expect(hotkeyProblem('Shift+A')).toMatch(/Use Ctrl, Alt/);
    expect(hotkeyProblem('Enter')).toMatch(/Use Ctrl, Alt/);
    expect(hotkeyProblem('Control+Shift')).toMatch(/Add a key/);
    expect(hotkeyProblem('Control+Л')).toMatch(/English keyboard layout/);
  });
});
