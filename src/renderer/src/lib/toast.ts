// toast.ts — the small floating status pill at the bottom of the window.
// A thin wrapper around `sonner`'s imperative `toast()` API (see App.tsx for
// the mounted <Toaster/> that actually renders these) — kept as a plain
// function rather than a Zustand store since sonner already owns the
// queue/stacking/dismiss state itself; `showToast()` exists purely so every
// call site keeps one small signature.
import { toast } from 'sonner';

export type ToastType = 'info' | 'success' | 'error';

export interface ToastExtras {
  /** A later toast with the same id replaces the earlier one instead of stacking under it. */
  id?: string;
  /** How long it stays, in ms. */
  duration?: number;
}

const DEFAULT_MS = 2600;
const ERROR_MS = 5000; // an error says what to do about it — that takes longer to read
const ACTION_MS = 12_000; // long enough to notice what is gone, read this and get to the button

let nextId = 0;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Imperative call, usable from anywhere (React or plain TS). */
export function showToast(message: string, type: ToastType = 'info', actionLabel?: string, actionFn?: () => void, extras: ToastExtras = {}): void {
  const id = extras.id ?? `toast-${++nextId}`;
  const action = actionLabel && actionFn ? { label: actionLabel, onClick: actionFn } : undefined;
  const duration = extras.duration ?? (action ? ACTION_MS : type === 'error' ? ERROR_MS : DEFAULT_MS);
  // The countdown is ours, not sonner's: sonner stops counting for as long
  // as the pointer rests on a toast, so one that appeared under an idle
  // mouse stayed on top of the window for good.
  const opts = { id, duration: Infinity, action };
  if (type === 'error') toast.error(message, opts);
  else if (type === 'success') toast.success(message, opts);
  else toast.info(message, opts);
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => dismissToast(id), duration));
}

export function dismissToast(id: string): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toast.dismiss(id);
}
