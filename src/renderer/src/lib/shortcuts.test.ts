import { describe, expect, it } from 'vitest';
import { ctrlLetter, digitIndex } from './shortcuts';

const press = (key: string, code: string, o = {}) => ({ key, code, ctrlKey: false, altKey: false, metaKey: false, ...o });

describe('ctrlLetter', () => {
  it('works by the physical key on a non-Latin layout', () => {
    expect(ctrlLetter(press('л', 'KeyK', { ctrlKey: true }))).toBe('k');
    expect(ctrlLetter(press('С', 'KeyC', { ctrlKey: true }))).toBe('c');
  });
  it('works by the letter on a Latin layout', () => {
    expect(ctrlLetter(press('K', 'KeyK', { ctrlKey: true }))).toBe('k');
    expect(ctrlLetter(press('d', 'KeyH', { ctrlKey: true }))).toBe('d'); // Dvorak
  });
  it('is not a shortcut without Ctrl, or with AltGr', () => {
    expect(ctrlLetter(press('k', 'KeyK'))).toBeNull();
    expect(ctrlLetter(press('k', 'KeyK', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(ctrlLetter(press('ArrowUp', 'ArrowUp', { ctrlKey: true }))).toBeNull();
  });
});

describe('digitIndex', () => {
  it('is a plain 1–9 only', () => {
    expect(digitIndex(press('1', 'Digit1'))).toBe(0);
    expect(digitIndex(press('9', 'Numpad9'))).toBe(8);
    expect(digitIndex(press('0', 'Digit0'))).toBeNull();
    expect(digitIndex(press('1', 'Digit1', { ctrlKey: true }))).toBeNull();
  });
});
