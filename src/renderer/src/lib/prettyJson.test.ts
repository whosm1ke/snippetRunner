import { describe, expect, it } from 'vitest';
import { prettyMaybeJson } from './prettyJson';

describe('prettyMaybeJson', () => {
  it('indents like JSON.stringify for ordinary values', () => {
    for (const value of [{ b: 1, a: [1, 2, { c: 'x, {y}: "z" \\ ' }], e: {}, f: [], n: null, t: true }, [[], [{}], 'Привіт']]) {
      expect(prettyMaybeJson(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2));
      expect(prettyMaybeJson(JSON.stringify(value, null, 4))).toBe(JSON.stringify(value, null, 2));
    }
  });
  it('never changes a value the command printed', () => {
    const out = prettyMaybeJson('{"id":12345678901234567890,"v":1.0,"a":1,"a":2}');
    expect(out).toBe('{\n  "id": 12345678901234567890,\n  "v": 1.0,\n  "a": 1,\n  "a": 2\n}');
  });
  it('leaves anything that is not a JSON object or array alone', () => {
    for (const text of ['', '  plain', '{not json}', '[1, 2', '42']) expect(prettyMaybeJson(text)).toBe(text);
  });
});
