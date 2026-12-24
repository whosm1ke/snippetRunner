import { describe, expect, it } from 'vitest';
import { nextSelectedIndex } from './selection';

describe('nextSelectedIndex', () => {
  it('follows the selected snippet when it moves', () => {
    expect(nextSelectedIndex(['c', 'a', 'b'], { id: 'c', index: 2 }, false)).toBe(0);
  });
  it('selects the neighbour when the snippet is gone', () => {
    expect(nextSelectedIndex(['a', 'c'], { id: 'b', index: 1 }, false)).toBe(1);
    expect(nextSelectedIndex(['a'], { id: 'b', index: 1 }, false)).toBe(0);
  });
  it('starts from the best match after the search text changed', () => {
    expect(nextSelectedIndex(['a', 'b'], { id: 'b', index: 1 }, true)).toBe(0);
  });
  it('has nothing to select in an empty list', () => {
    expect(nextSelectedIndex([], { id: 'a', index: 0 }, false)).toBe(-1);
    expect(nextSelectedIndex(['a'], { id: null, index: -1 }, false)).toBe(0);
  });
});
