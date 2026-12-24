// CantRead.tsx — shown instead of a list whose file could not be read. An
// empty list would say something that isn't true.
import type { ReactNode } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { EmptyState } from '../shared/EmptyState';

/** `text` is the main process's own message: it names the file and says what to do. */
export function CantRead({ what, text, onRetry }: { what: string; text: ReactNode; onRetry: () => void }) {
  return (
    <EmptyState icon={<TriangleAlert size={26} />} title={`Can’t read ${what} right now`} text={text}>
      <button type="button" className="btn btn-primary" onClick={onRetry}><RotateCcw /><span>Try again</span></button>
    </EmptyState>
  );
}
