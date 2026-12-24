// PipelineList.tsx — the saved pipelines, each with Run and Edit.
import { ArrowLeft, Play, Pencil, Clock } from 'lucide-react';
import { InfoHint } from '../../shared/InfoHint';
import { usePipelinesStore, openPipelineEditor, closePipelines } from '../../../store/usePipelinesStore';
import { useValuesForRun } from './useValuesForRun';

export function PipelineList() {
  const { pipelines } = usePipelinesStore();
  const { runWithGate, gateModal } = useValuesForRun();

  return (
    <>
      <div className="screen-header">
        <button type="button" className="icon-btn" title="Back" onClick={closePipelines}>
          <ArrowLeft size={16} />
        </button>
        <div className="screen-header-title">
          <h2>
            Pipelines <InfoHint text="Chain snippets with branching — run different steps depending on whether the previous one succeeded." />
          </h2>
        </div>
        <button type="button" className="btn btn-small" onClick={() => openPipelineEditor(null)}>
          + New pipeline
        </button>
      </div>
      <div className="screen-body no-scrollbar">
        {pipelines.length === 0 ? (
          <div className="variables-empty">No pipelines yet. Build a small graph of steps that branch on success/failure/output, then run it with one click.</div>
        ) : (
          <div className="groups-list">
            {pipelines.map((p) => (
              <div className="group-row" key={p.id}>
                <div className="group-row-info">
                  <div className="group-row-name">
                    {p.name || '(untitled pipeline)'}
                    {p.schedule?.enabled && (
                      <span className="schedule-badge" title="Runs automatically on a schedule">
                        <Clock size={11} />
                      </span>
                    )}
                  </div>
                  <div className="group-row-count">
                    {p.nodes.length} step{p.nodes.length === 1 ? '' : 's'} · {p.edges.length} connection{p.edges.length === 1 ? '' : 's'}
                  </div>
                  {p.description && <div className="group-row-description">{p.description}</div>}
                </div>
                <button type="button" className="btn btn-small btn-primary" onClick={() => runWithGate(p)}>
                  <Play size={13} fill="currentColor" stroke="none" />
                  <span>Run</span>
                </button>
                <button type="button" className="btn btn-small" onClick={() => openPipelineEditor(p)}>
                  <Pencil size={13} />
                  <span>Edit</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {gateModal}
    </>
  );
}
