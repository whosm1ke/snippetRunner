import { describe, expect, it } from 'vitest';
import { freeNodePosition } from './pipelineLayout';

describe('freeNodePosition', () => {
  it('never puts a new node on top of another', () => {
    const nodes: { x: number; y: number }[] = [];
    for (let i = 0; i < 50; i++) nodes.push(freeNodePosition(nodes));
    expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBe(50);
  });
  it('reuses the place of a deleted node, not that of a remaining one', () => {
    const [a, b, c] = [0, 1, 2].reduce<{ x: number; y: number }[]>((nodes) => [...nodes, freeNodePosition(nodes)], []);
    expect(freeNodePosition([b, c])).toEqual(a);
    expect(freeNodePosition([a, b, { x: c.x + 5, y: c.y - 3 }])).not.toEqual(c);
  });
});
