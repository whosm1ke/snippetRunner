// The stylesheets' own rules, checked as text: the two copies of the light
// theme are the same, text colors reach WCAG AA on every background they are
// used on, and no stylesheet invents a color of its own.
import { describe, expect, it } from 'vitest';
import { contrast } from './accent';

const files = import.meta.glob<string>('../../styles/*.css', { query: '?raw', import: 'default', eager: true });
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '');
const css = withoutComments(files['../../styles/tokens.css']);

function declarations(selector: string): Record<string, string> {
  const body = css.slice(css.indexOf(`${selector} {`)).match(/\{([^}]*)\}/)![1];
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')), d.slice(d.indexOf(':') + 1).trim()]));
}

const dark = declarations(':root');
const light = declarations(':root[data-theme="light"]');

it('the light theme is the same whether chosen or taken from Windows', () => {
  expect(declarations(':root:not([data-theme])')).toEqual(light);
});

describe.each([['dark', dark], ['light', { ...dark, ...light }]])('%s theme', (_name, theme) => {
  it.each(['--ink', '--ink-2', '--ink-3', '--ok', '--fail', '--warn', '--accent-text'])('%s is readable on every background', (color) => {
    for (const background of ['--surface', '--raised', '--hover', '--inset']) expect(contrast(theme[color], theme[background]), `${color} on ${background}`).toBeGreaterThanOrEqual(4.5);
  });
});

it.each(Object.keys(files).filter((f) => !f.endsWith('/tokens.css')))('%s takes its colors from the tokens', (file) => {
  const text = withoutComments(files[file]).replace(/url\([^)]*\)/g, '');
  expect(text.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi) ?? []).toEqual([]);
});
