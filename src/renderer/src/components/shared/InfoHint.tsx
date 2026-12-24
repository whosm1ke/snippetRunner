// InfoHint.tsx — a small "hover for details" affordance: an info glyph that
// carries its explanation as a native `title` tooltip instead of a
// permanently-visible line of text. Standard replacement for a
// `<span className="field-hint">…</span>`/`<p className="field-hint">…</p>`
// wherever that text was explaining a screen or a control rather than
// showing a live value (a live value like "3 selected" or "seconds" stays a
// plain visible field-hint — only free-standing explanatory prose moved to
// this) — keeps information-dense screens (canvas toolbars, card grids,
// screen headers) visually quiet while the explanation stays one hover away.
//
// A native tooltip never appears for the keyboard, so tabbing to the glyph
// shows the same text in a bubble. It is portaled to <body> like every other
// popup here: a dialog scrolls and would clip it.
import { useState, type FocusEvent } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

const BUBBLE_WIDTH = 260; // .info-hint-bubble's max-width in style.css

export function InfoHint({ text, size = 13 }: { text: string; size?: number }) {
  const [bubble, setBubble] = useState<{ left: number; top: number } | null>(null);

  function onFocus(e: FocusEvent<HTMLElement>) {
    if (!e.currentTarget.matches(':focus-visible')) return; // a mouse click: the tooltip is already there
    const box = e.currentTarget.getBoundingClientRect();
    setBubble({ left: Math.max(6, Math.min(box.left, window.innerWidth - BUBBLE_WIDTH - 6)), top: box.bottom + 6 });
  }

  return (
    <span className="info-hint" title={text} role="img" aria-label={text} tabIndex={0} onFocus={onFocus} onBlur={() => setBubble(null)}>
      <Info size={size} />
      {bubble && createPortal(<span className="info-hint-bubble" style={bubble} aria-hidden="true">{text}</span>, document.body)}
    </span>
  );
}
