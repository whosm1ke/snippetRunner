// window-bounds.ts — where the launcher goes and how big it is: pure
// arithmetic, kept apart from window.ts so it can be tested.
export interface Size {
  width: number;
  height: number;
}
export interface Bounds extends Size {
  x: number;
  y: number;
}

export const WINDOW_WIDTH = 760;
export const WINDOW_HEIGHT = 620;

// Below this, the header's search icon + 7 icon buttons (30px + 8px gaps)
// alone already need ~325px, leaving the search input too little room to be
// usable (see style.css's .search-input `min-width: 0` comment for what
// happens without a floor at all — the buttons get pushed off the header
// entirely and clipped) — picked as "still a comfortably usable launcher",
// not an arbitrary small number. MIN_WINDOW_HEIGHT keeps at least a couple
// of card rows visible under the header/tag-filters chrome.
export const MIN_WINDOW_WIDTH = 520;
export const MIN_WINDOW_HEIGHT = 440;

/** The size to start with: the saved one, unless it is missing, unusable (a hand-edited file) or below the current minimum. */
export function initialSize(saved: Partial<Size> | null | undefined): Size {
  const pick = (value: unknown, fallback: number, min: number): number => (Number.isFinite(value) ? Math.max(min, Math.round(value as number)) : fallback);
  return { width: pick(saved?.width, WINDOW_WIDTH, MIN_WINDOW_WIDTH), height: pick(saved?.height, WINDOW_HEIGHT, MIN_WINDOW_HEIGHT) };
}

/** Centered, a third of the way down, within a display's work area (which doesn't start at 0,0 on a second monitor or with the taskbar on the left or top). A size chosen on a bigger monitor is fitted to this one, or its search box could end up off-screen. */
export function launcherBounds(size: Size, workArea: Bounds): Bounds {
  const width = Math.max(MIN_WINDOW_WIDTH, Math.min(size.width, workArea.width));
  const height = Math.max(MIN_WINDOW_HEIGHT, Math.min(size.height, workArea.height));
  return {
    x: workArea.x + Math.max(0, Math.round((workArea.width - width) / 2)),
    y: workArea.y + Math.max(0, Math.round((workArea.height - height) / 3)),
    width,
    height,
  };
}

// With a display scale like 130%, Windows rounds to whole physical pixels,
// and a window asked for 760×620 reports up to 2px more or less.
const ROUNDING_PX = 3;

/** Whether `actual` is a different size than the one asked for, or just that one after rounding. */
export function isRealResize(actual: Size, asked: Size): boolean {
  return Math.abs(actual.width - asked.width) > ROUNDING_PX || Math.abs(actual.height - asked.height) > ROUNDING_PX;
}
