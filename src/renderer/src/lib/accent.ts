// accent.ts — the user picks one color; the interface needs three. A light
// yellow can't be text on white, and white text can't sit on it. These two
// rules derive what is missing so that any accent stays readable (WCAG AA,
// 4.5:1) in both themes.

export const DEFAULT_ACCENT = '#3d8bd9';

type Rgb = [number, number, number];

function parse(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m && [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((n) => n / 255).map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [parse(a), parse(b)].map((rgb) => luminance(rgb ?? [0, 0, 0]));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// The background of each theme that is hardest to read on: accent text is
// used on all of them.
const HARDEST_BACKGROUND = { dark: '#232322', light: '#efeeeb' };

/** The accent itself if it can be read as text in this theme, otherwise the nearest lighter (dark theme) or darker (light theme) shade that can. */
export function accentText(accent: string, theme: 'dark' | 'light'): string {
  const from = parse(accent) ?? parse(DEFAULT_ACCENT)!;
  const to = theme === 'dark' ? 255 : 0;
  for (let step = 0; step <= 50; step++) {
    const shade = toHex(from.map((n) => n + ((to - n) * step) / 50) as Rgb);
    if (contrast(shade, HARDEST_BACKGROUND[theme]) >= 4.5) return shade;
  }
  return theme === 'dark' ? '#ffffff' : '#000000';
}

/** Black or white, whichever reads better on the accent. */
export function onAccent(accent: string): '#ffffff' | '#101010' {
  return contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : '#101010';
}
