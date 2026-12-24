import { describe, expect, it } from 'vitest';
import { nextSelectedIndex } from './selection';

describe('nextSelectedIndex', () => {
  it('follows the selected snippet when it moves', () => {
    expect(nextSelectedIndex(['c', 'a', 'b'], { id: 'c', index: 2 }, null)).toBe(0);
  });
  it('selects the neighbour when the snippet is gone', () => {
    expect(nextSelectedIndex(['a', 'c'], { id: 'b', index: 1 }, null)).toBe(1);
    expect(nextSelectedIndex(['a'], { id: 'b', index: 1 }, null)).toBe(0);
  });
  it('starts from the best match after the search text changed', () => {
    expect(nextSelectedIndex(['a', 'b'], { id: 'b', index: 1 }, 'search')).toBe(0);
  });
  it('stays with the snippet under another tag, or starts at the top', () => {
    expect(nextSelectedIndex(['x', 'b', 'y'], { id: 'b', index: 5 }, 'tag')).toBe(1);
    expect(nextSelectedIndex(['x', 'y', 'z'], { id: 'b', index: 2 }, 'tag')).toBe(0);
  });
  it('has nothing to select in an empty list', () => {
    expect(nextSelectedIndex([], { id: 'a', index: 0 }, null)).toBe(-1);
    expect(nextSelectedIndex(['a'], { id: null, index: -1 }, null)).toBe(0);
  });
});
