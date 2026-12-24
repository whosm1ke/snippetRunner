// EmptyState.tsx — what a list says when it has nothing to show: which of
// the possible reasons it is, and the way out as `children` buttons.
import type { ReactNode } from 'react';

export function EmptyState({ icon, title, text, children }: { icon: ReactNode; title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon}
      <strong>{title}</strong>
      <p>{text}</p>
      {children && <div className="empty-state-actions">{children}</div>}
    </div>
  );
}
