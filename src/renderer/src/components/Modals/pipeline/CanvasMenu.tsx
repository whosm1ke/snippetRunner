// CanvasMenu.tsx — the right-click menu of the pipeline canvas: for a step or
// for a connection, told by the click itself which one it is about. The same
// things are in the inspector.
import { useRef, useState, type ReactNode } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { CopyPlus, Pencil, Trash2 } from 'lucide-react';
import type { PipelineEdge, PipelineNode } from '@shared/types';
import { canDuplicate, copyOfStep, withoutStep } from '../../../lib/pipelineEdits';
import { openModal } from '../../../store/useEditorStore';
import { openGroupEditor } from '../../../store/useGroupsStore';
import { ContextMenuItem } from '../../shared/ContextMenuItem';
import { state } from '../../../../modules/state';
import type { Selection } from './PipelineCanvas';

interface CanvasMenuProps {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  setNodes: (nodes: PipelineNode[]) => void;
  setEdges: (edges: PipelineEdge[]) => void;
  setSelection: (selection: Selection) => void;
  /** One element, which gets the menu. */
  children: ReactNode;
}

export function CanvasMenu({ nodes, edges, setNodes, setEdges, setSelection, children }: CanvasMenuProps) {
  const [target, setTarget] = useState<{ type: 'node' | 'edge'; id: string } | null>(null);
  const marked = useRef<Element | null>(null);

  const node = target?.type === 'node' ? nodes.find((n) => n.id === target.id) : undefined;
  const edge = target?.type === 'edge' ? edges.find((e) => e.id === target.id) : undefined;
  const snippet = node?.kind === 'step' && state.snippets.find((s) => s.id === node.snippetId);
  const group = node?.kind === 'group' && state.groups.find((g) => g.id === node.groupId);

  function duplicate(original: PipelineNode) {
    const copy = copyOfStep(original);
    setNodes([...nodes, copy]);
    setSelection({ type: 'node', id: copy.id });
  }
  function removeStep(id: string) {
    const rest = withoutStep({ nodes, edges }, id);
    setNodes(rest.nodes);
    setEdges(rest.edges);
    setSelection(null);
  }
  function removeConnection(id: string) {
    setEdges(edges.filter((e) => e.id !== id));
    setSelection(null);
  }

  return (
    // The mark says what the menu is for: it can open some way off, to fit the window.
    <ContextMenu.Root onOpenChange={(open) => marked.current?.toggleAttribute('data-menu', open)}>
      <ContextMenu.Trigger
        asChild
        onContextMenuCapture={(e) => {
          marked.current?.removeAttribute('data-menu');
          const at = e.target as Element;
          const step = at.closest('.react-flow__node');
          const connection = at.closest('.pipeline-edge-label, .react-flow__edge');
          marked.current = step?.querySelector('.pipeline-node') ?? connection;
          const id = (step ?? connection)?.getAttribute('data-id');
          setTarget(id ? { type: step ? 'node' : 'edge', id } : null);
          if (!id) { // the empty canvas: there is nothing to offer
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="context-menu" collisionPadding={8}>
          {node && (
            <>
              {snippet && <ContextMenuItem icon={<Pencil />} label="Edit snippet" onSelect={() => openModal(snippet)} />}
              {group && <ContextMenuItem icon={<Pencil />} label="Edit group" onSelect={() => openGroupEditor(group)} />}
              {canDuplicate(node) && <ContextMenuItem icon={<CopyPlus />} label="Duplicate step" onSelect={() => duplicate(node)} />}
              {canDuplicate(node) && <ContextMenu.Separator className="context-menu-sep" />}
              <ContextMenuItem icon={<Trash2 />} label="Delete step" keys="Del" danger onSelect={() => removeStep(node.id)} />
            </>
          )}
          {edge && (
            <>
              <ContextMenuItem icon={<Pencil />} label="Edit connection" onSelect={() => setSelection({ type: 'edge', id: edge.id })} />
              <ContextMenu.Separator className="context-menu-sep" />
              <ContextMenuItem icon={<Trash2 />} label="Delete connection" keys="Del" danger onSelect={() => removeConnection(edge.id)} />
            </>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
