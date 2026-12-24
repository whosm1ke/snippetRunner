import { describe, it, expect } from 'vitest';
import { SnippetSchema } from '@shared/types';
import { createVariants, fillPlaceholder, parseValues, variantName, variantsProblem } from './templateVariants';

const snippet = (over: object) => SnippetSchema.parse({ id: 's', name: 'Copy', command: 'c', ...over });

describe('generate variants', () => {
  it('fills in the chosen placeholder and leaves the others for the run', () => {
    expect(fillPlaceholder('robocopy {{src}} {{ dst }} /MIR {{src}}', 'src', 'C:\\a')).toBe('robocopy C:\\a {{ dst }} /MIR C:\\a');
  });

  it('takes values literally, dollar signs included', () => {
    expect(fillPlaceholder('echo {{x}}', 'x', '$& $1 $$')).toBe('echo $& $1 $$');
    expect(variantName('n {{value}}', 'Copy', '$&')).toBe('n $&');
  });

  it('makes one snippet per different value', () => {
    expect(parseValues(' a \r\n\n b\na')).toEqual(['a', 'b']);
    const made = createVariants(snippet({ command: 'x {{h}} {{p}}', pinned: true, runCount: 4, externalSource: 'http://x' }), 'h', ['a', 'b'], '');
    expect(made.map((s) => [s.name, s.command])).toEqual([['Copy (a)', 'x a {{p}}'], ['Copy (b)', 'x b {{p}}']]);
    expect(made[0]).toMatchObject({ pinned: false, runCount: 0, externalSource: null });
    expect(new Set(made.map((s) => s.id)).size).toBe(2);
  });

  it('fills in the steps of a sequence', () => {
    expect(createVariants(snippet({ steps: ['a {{h}}', 'b {{p}}'] }), 'h', ['1'], '')[0].steps).toEqual(['a 1', 'b {{p}}']);
  });

  it('fills in the environment, folder and stdin too', () => {
    const [made] = createVariants(snippet({ command: 'x', env: [{ key: 'T', value: 'a-{{h}}' }], cwd: 'C:\\{{h}}', stdin: '{{h}}{{p}}' }), 'h', ['1'], '');
    expect(made).toMatchObject({ env: [{ key: 'T', value: 'a-1' }], cwd: 'C:\\1', stdin: '1{{p}}' });
  });

  it('does not make a scheduled variant due right away', () => {
    const schedule = { enabled: true, type: 'interval', intervalMinutes: 5, lastRunAt: '2020-01-01T00:00:00.000Z' };
    const [made] = createVariants(snippet({ command: '{{h}}', schedule }), 'h', ['1'], '');
    expect(Date.now() - new Date(made.schedule!.lastRunAt!).getTime()).toBeLessThan(5000);
  });

  it('refuses what storage would cut', () => {
    const long = 'x'.repeat(4999);
    expect(variantsProblem(createVariants(snippet({ command: '{{h}}' }), 'h', [long + 'yy'], 'short'))).toMatch(/5001 characters, the limit is 5000/);
    expect(variantsProblem(createVariants(snippet({ command: '{{h}}' }), 'h', [long], ''))).toMatch(/name .* the limit is 200/);
    expect(variantsProblem(createVariants(snippet({ command: '{{h}}' }), 'h', ['ok'], ''))).toBeNull();
  });
});
