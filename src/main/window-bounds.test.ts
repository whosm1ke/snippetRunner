import { describe, expect, it } from 'vitest';
import { initialSize, isRealResize, launcherBounds } from './window-bounds';

describe('launcherBounds', () => {
  const size = { width: 760, height: 620 };

  it('centers within the work area of the display, wherever that display is', () => {
    expect(launcherBounds(size, { x: 0, y: 0, width: 1920, height: 1040 })).toEqual({ x: 580, y: 140, ...size });
    expect(launcherBounds(size, { x: -1920, y: 40, width: 1920, height: 1040 })).toEqual({ x: -1340, y: 180, ...size });
  });

  it('fits a size chosen on a bigger monitor, so the header stays on screen', () => {
    expect(launcherBounds({ width: 3000, height: 2000 }, { x: 0, y: 0, width: 1366, height: 728 })).toEqual({ x: 0, y: 0, width: 1366, height: 728 });
  });
});

describe('initialSize', () => {
  it('uses the saved size, and defaults for anything unusable', () => {
    expect(initialSize({ width: 900, height: 700 })).toEqual({ width: 900, height: 700 });
    expect(initialSize({ width: 100, height: 100 })).toEqual({ width: 520, height: 440 });
    expect(initialSize(null)).toEqual({ width: 760, height: 620 });
    expect(initialSize({ width: 'wide' as unknown as number })).toEqual({ width: 760, height: 620 });
  });
});

describe('isRealResize', () => {
  it('ignores what rounding at a fractional display scale does to the size', () => {
    expect(isRealResize({ width: 762, height: 622 }, { width: 760, height: 620 })).toBe(false);
    expect(isRealResize({ width: 760, height: 640 }, { width: 760, height: 620 })).toBe(true);
  });
});
