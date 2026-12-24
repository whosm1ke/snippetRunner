// DetailsRow.tsx — one label and its value in the details of a snippet or a
// group.
import type { ReactNode } from 'react';

export function DetailsRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="details-row">
      <div className="details-row-label">{label}</div>
      <div className="details-row-value">{children}</div>
    </div>
  );
}
