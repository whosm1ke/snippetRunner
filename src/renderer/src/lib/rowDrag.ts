// rowDrag.ts — moving rows of very different heights. The selected snippet is
// open and any row can have output under it, so measuring whole rows (what
// dnd-kit does by default) puts a tall one's middle far from where the hand
// is: it had to be dragged past several others to change places with the
// next, and the arrow keys didn't move it at all. Here a row is where its
// name is.
import { KeyboardCode, closestCenter, type ClientRect, type CollisionDetection, type KeyboardCoordinateGetter } from '@dnd-kit/core';

const LINE = 38; // about one closed row; only the order of distances matters

const line = (rect: ClientRect): ClientRect => ({ ...rect, height: LINE, bottom: rect.top + LINE });

export const closestRow: CollisionDetection = (args) =>
  closestCenter({ ...args, collisionRect: line(args.collisionRect), droppableRects: new Map([...args.droppableRects].map(([id, rect]) => [id, line(rect)])) });

/** One press of an arrow key: exactly one row up or down. */
export const nextRow: KeyboardCoordinateGetter = (event, { active, currentCoordinates, context }) => {
  const step = event.code === KeyboardCode.Down ? 1 : event.code === KeyboardCode.Up ? -1 : 0;
  if (!step) return undefined;
  event.preventDefault();
  const order = [...context.droppableRects].sort(([, a], [, b]) => a.top - b.top);
  const at = order.findIndex(([id]) => id === (context.over?.id ?? active));
  const target = order[at + step]?.[1];
  return target && { x: currentCoordinates.x, y: target.top };
};
