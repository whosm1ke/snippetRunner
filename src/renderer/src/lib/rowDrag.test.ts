import { describe, expect, it } from 'vitest';
import type { ClientRect } from '@dnd-kit/core';
import { closestRow, nextRow } from './rowDrag';

const rect = (top: number, height: number): ClientRect => ({ left: 0, right: 500, width: 500, top, bottom: top + height, height });
// The first row is open: four times as tall as the others.
const rects = new Map([['a', rect(0, 160)], ['b', rect(160, 38)], ['c', rect(198, 38)]]);
const containers = [...rects.keys()].map((id) => ({ id, data: { current: undefined }, disabled: false, key: id, node: { current: null }, rect: { current: null } }));

const over = (collisionRect: ClientRect) => closestRow({ active: { id: 'a' }, collisionRect, droppableRects: rects, droppableContainers: containers, pointerCoordinates: null } as never)[0].id;
const press = (code: string, at: string) => nextRow({ code, preventDefault: () => {} } as KeyboardEvent, { active: 'a', currentCoordinates: { x: 7, y: 0 }, context: { droppableRects: rects, over: { id: at } } } as never);

describe('dragging an open row', () => {
  it('is over the row its own name is at', () => {
    expect(over(rect(150, 160))).toBe('b');
    expect(over(rect(60, 160))).toBe('a');
  });
  it('moves by one row per arrow key, and stops at the ends', () => {
    expect(press('ArrowDown', 'a')).toEqual({ x: 7, y: 160 });
    expect(press('ArrowDown', 'b')).toEqual({ x: 7, y: 198 });
    expect(press('ArrowUp', 'c')).toEqual({ x: 7, y: 160 });
    expect(press('ArrowDown', 'c')).toBeUndefined();
    expect(press('KeyA', 'b')).toBeUndefined();
  });
});
