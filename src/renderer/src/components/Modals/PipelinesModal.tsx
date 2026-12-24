// PipelinesModal.tsx — the Pipelines screen: the list of saved pipelines, or
// the editor for one of them (pipeline/*).
import { useEffect } from 'react';
import { PipelineEditor } from './pipeline/PipelineEditor';
import { PipelineList } from './pipeline/PipelineList';
import { usePipelinesStore, consumePendingReopen } from '../../store/usePipelinesStore';
import { onBatchModalClosed } from '../../lib/events';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';

export function PipelinesModal() {
  const { open, view, editingId } = usePipelinesStore();
  // Subscribed once for the life of the app (this component is always
  // mounted by App.tsx, `open` just toggles what it renders) — reopens this
  // screen once the results modal a run handed off to (closePipelinesForRun)
  // is dismissed. A no-op for every other batch/group/tag-run's own results
  // modal closing, via pendingReopen's own guard.
  useEffect(() => onBatchModalClosed(consumePendingReopen), []);
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  return <div className={'screen' + (skipAnim ? ' screen-no-anim' : '')}>{view === 'list' ? <PipelineList /> : <PipelineEditor editingId={editingId} />}</div>;
}
