// ContextMenuItem.tsx — one line of a right-click menu.
import type { ReactNode } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';

export function ContextMenuItem({ icon, label, keys, danger, onSelect }: { icon: ReactNode; label: string; keys?: string; danger?: boolean; onSelect: () => void }) {
  return (
    <ContextMenu.Item className={danger ? 'context-menu-item danger' : 'context-menu-item'} onSelect={onSelect}>
      {icon}
      <span>{label}</span>
      {keys && <span className="key" aria-hidden="true">{keys}</span>}
    </ContextMenu.Item>
  );
}
