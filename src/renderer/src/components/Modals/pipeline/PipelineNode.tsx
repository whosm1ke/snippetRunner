// PipelineNode.tsx — one step on the pipeline canvas, whatever its kind: an
// icon for the kind, its name, and how it went in the latest run. Dragging,
// connecting, selecting and deleting are React Flow's (PipelineCanvas.tsx).
import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { CirclePause, Clock, Code, Layers, TriangleAlert, Workflow } from 'lucide-react';
import { StateIcon } from '../../shared/StateIcon';
import type { FlowNode } from '../../../lib/pipelineFlow';
import { nodeText } from '../../../lib/pipelineText';
import { useNodeRunState } from '../../../lib/pipelineRunState';
import { useSnippetsVersion } from '../../../store/useSnippetsVersion';

export const KIND_ICON = { step: Code, delay: Clock, gate: CirclePause, pipeline: Workflow, group: Layers };

export const PipelineNode = memo(function PipelineNode({ id, data, selected }: NodeProps<FlowNode>) {
  useSnippetsVersion(); // the snippet or group it points at can be edited from the inspector
  const run = useNodeRunState(id);
  const { title, note, broken, icon } = nodeText(data);
  const Icon = broken ? TriangleAlert : KIND_ICON[data.kind];
  return (
    <div className={['pipeline-node', selected && 'selected', broken && 'broken', run && `run-${run}`].filter(Boolean).join(' ')}>
      <Handle type="target" position={Position.Left} id="in" className="pipeline-handle" />
      {icon ? <span className="pipeline-node-emoji" aria-hidden="true">{icon}</span> : <Icon />}
      <span className="pipeline-node-text">
        <span className="pipeline-node-title cut" data-tip-cut="">{title}</span>
        {note && <span className="pipeline-node-note cut" data-tip-cut="">{note}</span>}
      </span>
      {run && <span className="pipeline-node-state"><StateIcon state={run} /></span>}
      <Handle type="source" position={Position.Right} id="out" className="pipeline-handle" />
    </div>
  );
});
