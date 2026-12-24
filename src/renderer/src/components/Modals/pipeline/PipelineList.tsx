// PipelineList.tsx — the saved pipelines, each with Run and Edit.
import { ArrowLeft, Clock, Pencil, Play, Plus, Workflow } from 'lucide-react';
import type { Pipeline } from '@shared/types';
import { NO_NAME } from '../../../lib/pipelineText';
import { scheduleDescription } from '../../../lib/scheduleOverview';
import { usePipelinesStore, openPipelineEditor, closePipelines } from '../../../store/usePipelinesStore';
import { EmptyState } from '../../shared/EmptyState';
import { IconButton } from '../../shared/IconButton';
import { useValuesForRun } from './useValuesForRun';

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

function PipelineRow({ pipeline, first, last, onRun }: { pipeline: Pipeline; first: boolean; last: boolean; onRun: () => void }) {
  const name = pipeline.name || NO_NAME.pipeline;
  const schedule = pipeline.schedule?.enabled ? pipeline.schedule : null;
  return (
    <div className={['rail-row entry', first && 'rail-first', last && 'rail-last'].filter(Boolean).join(' ')} role="group" aria-label={name}>
      <span className="rail-node"><Workflow /></span>
      <div className="rail-main">
        <div className="entry-line">
          <strong className="entry-name cut" data-tip-cut="">{name}</strong>
          {schedule && <span className="card-badge" role="img" aria-label="Runs on a schedule" data-tip="Runs on a schedule"><Clock /></span>}
          <span className="spacer" />
          {schedule && <span className="entry-meta cut" data-tip-cut="">{scheduleDescription(schedule)}</span>}
          <button type="button" className="btn entry-run" onClick={onRun}><Play fill="currentColor" stroke="none" /><span>Run</span></button>
          <button type="button" className="btn" onClick={() => openPipelineEditor(pipeline)}><Pencil /><span>Edit</span></button>
        </div>
        <p className="entry-text">
          {count(pipeline.nodes.length, 'step')}, {count(pipeline.edges.length, 'connection')}
          {pipeline.description && ` · ${pipeline.description}`}
        </p>
      </div>
    </div>
  );
}

export function PipelineList() {
  const { pipelines } = usePipelinesStore();
  const { runPipeline, valuesDialog } = useValuesForRun();
  return (
    <>
      <div className="screen-header">
        <IconButton label="Back" onClick={closePipelines}><ArrowLeft /></IconButton>
        <div className="screen-header-title">
          <h2>Pipelines</h2>
          <span className="field-hint">Steps that branch on success or failure</span>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openPipelineEditor(null)}><Plus /><span>New pipeline</span></button>
      </div>
      <div className="screen-body">
        {pipelines.length === 0 ? (
          <EmptyState icon={<Workflow size={26} />} title="No pipelines yet" text="Like a group, but each step decides what comes next: go on if it succeeds, do something else if it fails." />
        ) : (
          <div className="entries">
            {pipelines.map((p, i) => <PipelineRow key={p.id} pipeline={p} first={i === 0} last={i === pipelines.length - 1} onRun={() => void runPipeline(p)} />)}
          </div>
        )}
      </div>
      {valuesDialog}
    </>
  );
}
