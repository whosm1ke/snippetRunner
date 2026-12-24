// PipelineCanvas.tsx — the graph itself, on @xyflow/react, which owns
// dragging, connecting, pan and zoom, selecting several and the Delete key.
//
// Fully controlled: PipelineEditor.tsx holds the steps and connections in
// this app's own shape, and React Flow's is derived from them on every
// render (lib/pipelineFlow.ts), never kept as a second copy. A pipeline has
// at most 50 steps, well within where that stays fast.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  applyNodeChanges,
  applyEdgeChanges,
  useReactFlow,
  useStore,
  useStoreApi,
  type Connection,
  type NodeChange,
  type EdgeChange,
  type OnConnect,
  type IsValidConnection,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { Maximize, Minus, Plus } from 'lucide-react';
import type { PipelineNode as Step, PipelineEdge } from '@shared/types';
import { IconButton } from '../../shared/IconButton';
import { tryCreatePipelineEdge } from '../../../lib/utils';
import { showToast } from '../../../lib/toast';
import { isScreenCovered } from '../../../lib/surfaces';
import { NODE_WIDTH, toFlowNode, fromFlowNode, toFlowEdge, fromFlowEdge, type FlowNode, type ConditionEdge } from '../../../lib/pipelineFlow';
import { conditionLabel, nodeText } from '../../../lib/pipelineText';
import { PipelineNode } from './PipelineNode';
import { PipelineConditionEdge } from './PipelineConditionEdge';

const nodeTypes = { pipelineStep: PipelineNode };
const edgeTypes = { condition: PipelineConditionEdge };
// Constants, not literals in the JSX below: React Flow's effects depend on
// them by identity, and a new object on every render would fit the view,
// render, and fit it again without end.
const FIT_VIEW_OPTIONS = { padding: 0.14, maxZoom: 1 }; // room for the handles, which stick out of a step's own box
const PRO_OPTIONS = { hideAttribution: true };
const DELETE_KEYS = ['Delete', 'Backspace'];
// React Flow listens for them on the whole document, so without this Delete
// pressed in the results window removed the selected step behind it.
const handleBeforeDelete = async () => !isScreenCovered();

/** `nodes` is two or more steps selected together (Shift+drag, Ctrl+click) — to move or delete them as one; the Inspector shows only a single step or connection. */
export type Selection = { type: 'node' | 'edge'; id: string } | { type: 'nodes'; ids: string[] } | null;

/** While a rubber band is being dragged even a single caught step counts as `nodes`: showing its Inspector halfway would narrow the canvas under the pointer. */
function selectionOf(ids: string[], rubberBand: boolean): Selection {
  if (ids.length === 0) return null;
  return ids.length === 1 && !rubberBand ? { type: 'node', id: ids[0] } : { type: 'nodes', ids };
}

interface PipelineCanvasProps {
  nodes: Step[];
  edges: PipelineEdge[];
  selection: Selection;
  onNodesChange: (nodes: Step[]) => void;
  onEdgesChange: (edges: PipelineEdge[]) => void;
  onSelectionChange: (selection: Selection) => void;
  /** Raise it to fit the whole graph in view again. It is fitted once by itself, when the editor opens. */
  fitViewSignal: number;
}

const EDGE_GAP = 16; // how close to the edge of the canvas a selected step may be

/** Selecting something opens the inspector, which takes its room from the canvas. This moves the view aside if that is where the selected step was. */
function useSelectedInView(selected: Step | undefined): void {
  const { getViewport, setViewport } = useReactFlow();
  const width = useStore((s) => s.width);
  const store = useStoreApi();
  const at = useRef(selected);
  at.current = selected;
  const id = selected?.id;
  useEffect(() => {
    const step = at.current;
    if (!step || store.getState().nodeLookup.get(step.id)?.dragging) return;
    const { x, y, zoom } = getViewport();
    const left = step.x * zoom + x;
    const hidden = Math.min(left - EDGE_GAP, Math.max(0, left + NODE_WIDTH * zoom - (width - EDGE_GAP)));
    if (hidden > 0) void setViewport({ x: x - hidden, y, zoom }, { duration: moveMs() });
  }, [id, width, store, getViewport, setViewport]);
}

/** Zoom and fit buttons, and whatever else needs React Flow's own context. */
function View({ fitViewSignal, selected }: { fitViewSignal: number; selected: Step | undefined }) {
  useSelectedInView(selected);
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  const zoom = useStore((s) => s.transform[2]);
  const frame = useStore((s) => s.domNode);
  useEffect(() => {
    if (fitViewSignal === 0) return;
    // The next frame: only then are the new positions known to React Flow.
    const raf = requestAnimationFrame(() => fitView({ ...FIT_VIEW_OPTIONS, duration: moveMs() }));
    return () => cancelAnimationFrame(raf);
  }, [fitViewSignal, fitView]);
  // A step's dots shrink with the view, but the area that catches the
  // pointer must not (flows.css, .pipeline-handle).
  useEffect(() => { frame?.style.setProperty('--zoom', String(zoom)); }, [frame, zoom]);
  return (
    <Panel position="bottom-left" className="pipeline-zoom">
      <IconButton label="Zoom in" onClick={() => void zoomIn({ duration: moveMs() })}><Plus /></IconButton>
      <IconButton label="Zoom out" onClick={() => void zoomOut({ duration: moveMs() })}><Minus /></IconButton>
      <IconButton label="Fit to view" onClick={() => void fitView({ ...FIT_VIEW_OPTIONS, duration: moveMs() })}><Maximize /></IconButton>
    </Panel>
  );
}

/** The app's own "something moves" duration, 0 when animation is turned off in Windows. */
function moveMs(): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--slow'));
}

export function PipelineCanvas({ nodes, edges, selection, onNodesChange, onEdgesChange, onSelectionChange, fitViewSignal }: PipelineCanvasProps) {
  const selectedNodeIds = useMemo(
    () => new Set(selection?.type === 'node' ? [selection.id] : selection?.type === 'nodes' ? selection.ids : []),
    [selection]
  );
  const selectedEdgeId = selection?.type === 'edge' ? selection.id : null;

  // The same object for a step nothing happened to. React Flow takes a new
  // one for a step that was replaced and forgets where its handles are; with
  // a fresh object for every step on every render no connection was ever
  // drawn, and dragging a new one ended in "Maximum update depth exceeded".
  const nodeCacheRef = useRef(new Map<string, { source: Step; flowNode: FlowNode }>());
  const flowNodes: FlowNode[] = useMemo(() => {
    const next = new Map<string, { source: Step; flowNode: FlowNode }>();
    const result = nodes.map((source) => {
      const selected = selectedNodeIds.has(source.id);
      const { title, note } = nodeText(source);
      const ariaLabel = note ? `${title}, ${note}` : title;
      const cached = nodeCacheRef.current.get(source.id);
      const same = cached && cached.source === source && cached.flowNode.selected === selected && cached.flowNode.ariaLabel === ariaLabel;
      const flowNode = same ? cached.flowNode : toFlowNode(source, selected, ariaLabel);
      next.set(source.id, { source, flowNode });
      return flowNode;
    });
    nodeCacheRef.current = next; // without the steps that are gone
    return result;
  }, [nodes, selectedNodeIds]);
  const titles = nodes.map((n) => nodeText(n).title).join('\n');
  const flowEdges: ConditionEdge[] = useMemo(() => {
    const titleOf = (id: string) => {
      const node = nodes.find((n) => n.id === id);
      return node ? nodeText(node).title : '?';
    };
    return edges.map((e) =>
      toFlowEdge(e, e.id === selectedEdgeId, {
        name: `${titleOf(e.from)} to ${titleOf(e.to)}: ${conditionLabel(e)}`,
        onSelect: () => onSelectionChange({ type: 'edge', id: e.id }),
        onRemove: () => {
          onEdgesChange(edges.filter((x) => x.id !== e.id));
          if (selectedEdgeId === e.id) onSelectionChange(null);
        },
      })
    );
    // `titles`, not `nodes`: moving a step must not rebuild the connections.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edges, selectedEdgeId, titles]);

  // On the way back too, a step or connection the change didn't touch keeps
  // its object, for the same reason.
  const rubberBandRef = useRef(false);
  const handleSelectionStart = useCallback(() => { rubberBandRef.current = true; }, []);
  const handleSelectionEnd = useCallback(() => {
    rubberBandRef.current = false;
    onSelectionChange(selectionOf([...selectedNodeIds], false));
  }, [selectedNodeIds, onSelectionChange]);
  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowNode>[]) => {
      const prevById = new Map(flowNodes.map((n) => [n.id, n]));
      const sourceById = new Map(nodes.map((n) => [n.id, n]));
      const updated = applyNodeChanges<FlowNode>(changes, flowNodes);
      onNodesChange(updated.map((n) => (n === prevById.get(n.id) ? sourceById.get(n.id)! : fromFlowNode(n))));

      // Not React Flow's own onSelectionChange: `selected` is derived from
      // this app's selection, so by the time it would fire the click has
      // been undone again, and it never does.
      if (changes.some((c) => c.type === 'select')) {
        onSelectionChange(selectionOf(updated.filter((n) => n.selected).map((n) => n.id), rubberBandRef.current));
      }
    },
    [flowNodes, nodes, onNodesChange, onSelectionChange]
  );
  // Edge selection doesn't come from here: a rubber-band drag also reports
  // every connection between the nodes it caught. handleEdgeClick and
  // handlePaneClick below are the two gestures that change it.
  const handleEdgesChange = useCallback(
    (allChanges: EdgeChange<ConditionEdge>[]) => {
      const changes = allChanges.filter((c) => c.type !== 'select');
      if (changes.length === 0) return;
      const prevById = new Map(flowEdges.map((e) => [e.id, e]));
      const sourceById = new Map(edges.map((e) => [e.id, e]));
      const updated = applyEdgeChanges<ConditionEdge>(changes, flowEdges);
      onEdgesChange(updated.map((e) => (e === prevById.get(e.id) ? sourceById.get(e.id)! : fromFlowEdge(e))));
    },
    [flowEdges, edges, onEdgesChange]
  );

  // In a controlled canvas a deleted step's connections are ours to remove.
  const handleNodesDelete = useCallback(
    (deleted: FlowNode[]) => {
      const removedIds = new Set(deleted.map((n) => n.id));
      onEdgesChange(edges.filter((e) => !removedIds.has(e.from) && !removedIds.has(e.to)));
      if (selection?.type === 'nodes' || (selection?.type === 'node' && removedIds.has(selection.id))) onSelectionChange(null);
    },
    [edges, onEdgesChange, selection, onSelectionChange]
  );

  const isValidConnection: IsValidConnection = useCallback((conn) => conn.source !== conn.target, []);

  const handleConnect: OnConnect = useCallback(
    (connection: Connection) => {
      const { source, target } = connection;
      if (!source || !target) return;
      const result = tryCreatePipelineEdge(edges, source, target);
      if (!result.ok) {
        showToast(result.error, 'error');
        return;
      }
      onEdgesChange([...edges, result.edge]);
      onSelectionChange({ type: 'edge', id: result.edge.id });
    },
    [edges, onEdgesChange, onSelectionChange]
  );

  // Dragging the end of a connection onto another step keeps its condition.
  const handleReconnect = useCallback(
    (oldEdge: ConditionEdge, newConnection: Connection) => {
      const { source, target } = newConnection;
      if (!source || !target) return;
      const result = tryCreatePipelineEdge(edges.filter((e) => e.id !== oldEdge.id), source, target);
      if (!result.ok) {
        showToast(result.error, 'error');
        return;
      }
      onEdgesChange(edges.map((e) => (e.id === oldEdge.id ? { ...e, from: source, to: target } : e)));
    },
    [edges, onEdgesChange]
  );

  // The line itself; its label has its own click handler (PipelineConditionEdge.tsx).
  const handleEdgeClick = useCallback((_e: React.MouseEvent, edge: ConditionEdge) => onSelectionChange({ type: 'edge', id: edge.id }), [onSelectionChange]);
  const handlePaneClick = useCallback(() => onSelectionChange(null), [onSelectionChange]);

  const handleNodeContextMenu = useCallback(
    (e: React.MouseEvent, node: FlowNode) => {
      e.preventDefault();
      onNodesChange(nodes.filter((n) => n.id !== node.id));
      onEdgesChange(edges.filter((x) => x.from !== node.id && x.to !== node.id));
      if (selection?.type === 'nodes' || selection?.id === node.id) onSelectionChange(null);
    },
    [nodes, edges, selection, onNodesChange, onEdgesChange, onSelectionChange]
  );

  return (
    <ReactFlowProvider>
      <ReactFlow<FlowNode, ConditionEdge>
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onNodesDelete={handleNodesDelete}
        onConnect={handleConnect}
        onReconnect={handleReconnect}
        isValidConnection={isValidConnection}
        onEdgeClick={handleEdgeClick}
        onPaneClick={handlePaneClick}
        onSelectionStart={handleSelectionStart}
        onSelectionEnd={handleSelectionEnd}
        onBeforeDelete={handleBeforeDelete}
        onNodeContextMenu={handleNodeContextMenu}
        deleteKeyCode={DELETE_KEYS}
        // Pressing the mouse on a handle focuses it, and by default React
        // Flow then recenters the view — away from under the new connection.
        autoPanOnNodeFocus={false}
        // The label is the keyboard's way to a connection.
        edgesFocusable={false}
        connectionRadius={40}
        reconnectRadius={16}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        minZoom={0.2}
        maxZoom={2}
        proOptions={PRO_OPTIONS}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1.5} />
        <MiniMap className="pipeline-minimap" pannable zoomable nodeBorderRadius={12} style={{ width: 112, height: 66 }} />
        <View fitViewSignal={fitViewSignal} selected={selection?.type === 'node' ? nodes.find((n) => n.id === selection.id) : undefined} />
      </ReactFlow>
    </ReactFlowProvider>
  );
}
