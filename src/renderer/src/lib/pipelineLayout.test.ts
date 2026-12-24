import { describe, expect, it } from 'vitest';
import { NODE_HEIGHT, NODE_WIDTH } from './pipelineFlow';
import { freeNodePosition } from './pipelineLayout';

describe('freeNodePosition', () => {
  it('goes on to the right, with room for the label of a connection', () => {
    const first = freeNodePosition([]);
    const second = freeNodePosition([first]);
    expect(second).toEqual({ x: first.x + NODE_WIDTH + 110, y: first.y });
  });

  it('puts several steps after the same one below each other', () => {
    const first = freeNodePosition([]);
    const second = freeNodePosition([first], first);
    const third = freeNodePosition([first, second], first);
    expect(third.x).toBe(second.x);
    expect(third.y).toBeGreaterThanOrEqual(second.y + NODE_HEIGHT);
  });

  it('stacks steps that are not connected yet, so that every connection from the first can be seen', () => {
    const first = freeNodePosition([]);
    const second = freeNodePosition([first], first);
    const third = freeNodePosition([first, second], second, true);
    expect(third).toEqual({ x: second.x, y: second.y + NODE_HEIGHT + 32 });
  });

  it('never covers another step', () => {
    const nodes: { x: number; y: number }[] = [];
    for (let i = 0; i < 50; i++) nodes.push(freeNodePosition(nodes, nodes[(i * 7) % Math.max(nodes.length, 1)]));
    for (const a of nodes) {
      const near = nodes.filter((b) => b !== a && Math.abs(a.x - b.x) < NODE_WIDTH && Math.abs(a.y - b.y) < NODE_HEIGHT);
      expect(near).toEqual([]);
    }
  });
});
