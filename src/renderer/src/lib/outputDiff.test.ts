import { describe, expect, it } from 'vitest';
import { diffStoredOutputs } from './outputDiff';

describe('diffStoredOutputs', () => {
  it('lists only changed lines', () => {
    expect(diffStoredOutputs('a\nb\nc\n', 'a\nx\nc\n')).toEqual({ lines: [{ added: false, text: 'b' }, { added: true, text: 'x' }], partial: false });
  });
  it('finds no differences between two identical sequence runs', () => {
    const stored = '--- step 1 ---\none\n\n--- step 2 ---\ntwo\n';
    expect(diffStoredOutputs(stored, stored).lines).toEqual([]);
  });
  it('does not report where a long output was cut as a change', () => {
    const lines = Array.from({ length: 400 }, (_, i) => `line number ${i}`);
    const before = lines.join('\n').slice(0, 4000);
    const after = ['new first line', ...lines].join('\n').slice(0, 4000);
    expect(diffStoredOutputs(before, after)).toEqual({ lines: [{ added: true, text: 'new first line' }], partial: true });
  });
});
