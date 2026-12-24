import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCENT, accentText, contrast, onAccent } from './accent';

// Every swatch in Settings, and the colors a color picker makes easy to hit.
const ACCENTS = [DEFAULT_ACCENT, '#6e8bff', '#8a63f2', '#ff6bcb', '#ff6b6b', '#f5a623', '#e0c341', '#4bd08b', '#3fc7c7', '#000000', '#ffffff', '#ffff00', '#0000ff', '#808080'];
const BACKGROUNDS = { dark: ['#1a1a19', '#232322', '#201f1e', '#131312'], light: ['#f6f6f4', '#ffffff', '#fbfbfa', '#efeeeb'] } as const;

describe('contrast', () => {
  it('matches the WCAG extremes', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBe(1);
  });
});

describe.each(ACCENTS)('accent %s', (accent) => {
  it.each(['dark', 'light'] as const)('is readable as text everywhere in the %s theme', (theme) => {
    for (const background of BACKGROUNDS[theme]) expect(contrast(accentText(accent, theme), background)).toBeGreaterThanOrEqual(4.5);
  });
  it('has readable text on it', () => {
    expect(contrast(onAccent(accent), accent)).toBeGreaterThanOrEqual(4.5);
  });
});

it('leaves an accent that already reads well alone', () => {
  expect(accentText('#e0c341', 'dark')).toBe('#e0c341');
});

it('survives a broken stored value', () => {
  expect(accentText('red', 'dark')).toBe(accentText(DEFAULT_ACCENT, 'dark'));
});
