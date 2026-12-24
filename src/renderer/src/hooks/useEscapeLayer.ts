// useEscapeLayer.ts — registers a dialog that lives in a component's own
// state on lib/surfaces.ts's stack for as long as it is open, so Escape
// closes it before anything under it.
import { useEffect, useRef } from 'react';
import { pushLayer } from '../lib/surfaces';

export function useEscapeLayer(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  useEffect(() => (open ? pushLayer(() => closeRef.current()) : undefined), [open]);
}
