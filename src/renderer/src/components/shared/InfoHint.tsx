// InfoHint.tsx — an explanation one hover (or one Tab) away, for the few
// places where a short label isn't enough. Shown by lib/tooltip.ts.
import { Info } from 'lucide-react';

export function InfoHint({ text }: { text: string; size?: number }) {
  return (
    <span className="info-hint" role="img" aria-label={text} data-tip={text} tabIndex={0}>
      <Info />
    </span>
  );
}
