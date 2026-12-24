// FileOrFolderMenu.tsx — a button that first asks "a file or a folder?" and
// then opens the matching native dialog. Windows has no dialog that offers
// both: asked for both, it shows only folders, and a single file could never
// be picked.
import type { ReactElement } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';

interface FileOrFolderMenuProps {
  onPick: (kind: 'file' | 'folder') => void;
  /** The button that opens the menu. */
  children: ReactElement;
}

export function FileOrFolderMenu({ onPick, children }: FileOrFolderMenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="copy-dropdown" align="start" sideOffset={4} onEscapeKeyDown={(e) => e.stopPropagation()}>
          <DropdownMenu.Item className="copy-dropdown-item" onSelect={() => onPick('file')}>
            A file…
          </DropdownMenu.Item>
          <DropdownMenu.Item className="copy-dropdown-item" onSelect={() => onPick('folder')}>
            A folder…
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
