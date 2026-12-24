// PipelineConditionEdge.tsx — a connection between two steps: a curve, and
// on it the condition under which the second one runs. The condition is a
// button that selects the connection, which opens it in the inspector; a
// right click deletes it.
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';
import type { ConditionEdge } from '../../../lib/pipelineFlow';
import { conditionLabel } from '../../../lib/pipelineText';
import { useEdgeFollowed } from '../../../lib/pipelineRunState';

export function PipelineConditionEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<ConditionEdge>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const followed = useEdgeFollowed(id);
  if (!data) return null;
  const className = ['pipeline-edge', selected && 'selected', followed !== undefined && (followed ? 'followed' : 'not-followed')].filter(Boolean).join(' ');
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={20} className={className} />
      <EdgeLabelRenderer>
        <button
          type="button"
          className={`pipeline-edge-label cut ${data.condition}${selected ? ' selected' : ''}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          aria-label={data.name}
          aria-pressed={selected}
          data-tip="Click to edit, right-click to delete"
          onClick={(e) => {
            e.stopPropagation();
            data.onSelect();
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            data.onRemove();
          }}
        >
          {conditionLabel(data)}
        </button>
      </EdgeLabelRenderer>
    </>
  );
}
