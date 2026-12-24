// CardContextMenu.tsx — the right-click menu of the snippet list. One menu
// for the whole list (a library can have a thousand rows), told by the click
// itself which snippet it is about.
import { useRef, useState, type ReactNode } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { Copy, CopyPlus, Layers, Pencil, Play, Star, Terminal, Trash2 } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { snippetPlaceholders } from '../../lib/utils';
import { copyCommand, duplicateWithToast, openInTerminal, removeSnippet } from '../../lib/snippetCommands';
import { togglePin } from '../../lib/snippetsStore';
import { runFromCard } from '../../lib/cardActions';
import { openModal } from '../../store/useEditorStore';
import { openTemplateGenerator } from '../../store/useTemplateStore';
import { state } from '../../../modules/state';

function Item({ icon, label, keys, danger, onSelect }: { icon: ReactNode; label: string; keys?: string; danger?: boolean; onSelect: () => void }) {
  return (
    <ContextMenu.Item className={danger ? 'context-menu-item danger' : 'context-menu-item'} onSelect={onSelect}>
      {icon}
      <span>{label}</span>
      {keys && <span className="key" aria-hidden="true">{keys}</span>}
    </ContextMenu.Item>
  );
}

export function CardContextMenu({ children }: { children: ReactNode }) {
  const [snippet, setSnippet] = useState<Snippet | null>(null);
  const rowRef = useRef<HTMLElement | null>(null);
  return (
    // The menu can open some way off the click, to fit the window; the marked row says what it is for.
    <ContextMenu.Root onOpenChange={(open) => rowRef.current?.toggleAttribute('data-menu', open)}>
      <ContextMenu.Trigger
        asChild
        onContextMenuCapture={(e) => {
          rowRef.current?.removeAttribute('data-menu');
          rowRef.current = (e.target as Element).closest<HTMLElement>('.card');
          const found = state.snippets.find((s) => s.id === rowRef.current?.dataset.snippetId) ?? null;
          setSnippet(found);
          if (!found) { // between the rows, on a heading: there is nothing to offer
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="context-menu" collisionPadding={8}>
          {snippet && (
            <>
              <Item icon={<Play fill="currentColor" stroke="none" />} label="Run" keys="Enter" onSelect={() => void runFromCard(snippet)} />
              <Item icon={<Terminal />} label="Open in terminal" onSelect={() => void openInTerminal(snippet)} />
              <Item icon={<Copy />} label="Copy command" keys="Ctrl C" onSelect={() => void copyCommand(snippet)} />
              <Item icon={<Pencil />} label="Edit" onSelect={() => openModal(snippet)} />
              <Item icon={<CopyPlus />} label="Duplicate" keys="Ctrl D" onSelect={() => void duplicateWithToast(snippet)} />
              <Item icon={<Star />} label={snippet.pinned ? 'Unpin' : 'Pin to top'} keys="Ctrl P" onSelect={() => void togglePin(snippet.id)} />
              {snippetPlaceholders(snippet).length > 0 && <Item icon={<Layers />} label="Generate variants…" onSelect={() => openTemplateGenerator(snippet)} />}
              <ContextMenu.Separator className="context-menu-sep" />
              <Item icon={<Trash2 />} label="Delete" danger onSelect={() => void removeSnippet(snippet)} />
            </>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
