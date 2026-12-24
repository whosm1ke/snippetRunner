// tooltip.ts — one tooltip for the whole window. Any element with `data-tip`
// gets it: after a short rest of the pointer, or at once when reached with
// the keyboard. `data-tip-cut` instead shows the element's own text, and
// only when it doesn't fit. Shown to the eye only — a control still needs
// its own accessible name (shared/IconButton.tsx has both).
const DELAY_MS = 400;
const GAP = 6;
const EDGE = 6;

let shown: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const box = document.createElement('div');
box.className = 'tooltip';
box.setAttribute('aria-hidden', 'true');

function textFor(el: HTMLElement): string {
  if (el.dataset.tip) return el.innerText?.trim() === el.dataset.tip ? '' : el.dataset.tip; // a button that already shows this word needs no tooltip
  return el.scrollWidth > el.clientWidth ? el.textContent ?? '' : '';
}

function show(el: HTMLElement): void {
  const text = el.isConnected ? textFor(el) : '';
  if (!text) return;
  box.textContent = text;
  document.body.appendChild(box);
  const at = el.getBoundingClientRect();
  const { width, height } = box.getBoundingClientRect();
  const left = Math.min(Math.max(EDGE, at.left + at.width / 2 - width / 2), window.innerWidth - width - EDGE);
  const below = at.bottom + GAP;
  box.style.left = `${Math.max(EDGE, left)}px`;
  box.style.top = `${below + height > window.innerHeight - EDGE ? Math.max(EDGE, at.top - GAP - height) : below}px`;
}

function hide(): void {
  clearTimeout(timer);
  shown = null;
  box.remove();
}

function target(e: Event): HTMLElement | null {
  return e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip], [data-tip-cut]') : null;
}

document.addEventListener('pointerover', (e) => {
  const el = target(e);
  if (el === shown) return;
  hide();
  if (!el || e.pointerType === 'touch') return;
  shown = el;
  timer = setTimeout(() => show(el), DELAY_MS);
});
document.addEventListener('focusin', (e) => {
  const el = target(e);
  if (!el?.matches(':focus-visible')) return;
  hide();
  shown = el;
  show(el);
});
for (const type of ['pointerdown', 'keydown', 'wheel', 'focusout', 'pointerleave']) document.addEventListener(type, hide, { capture: true, passive: true });
window.addEventListener('blur', hide);
