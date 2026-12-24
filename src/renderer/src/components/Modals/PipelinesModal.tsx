// PipelinesModal.tsx — the Pipelines screen: the list of saved pipelines, or
// the editor for one of them (pipeline/*). The editor covers the nav bar
// too, because it can hold unsaved work.
import { PipelineEditor } from './pipeline/PipelineEditor';
import { PipelineList } from './pipeline/PipelineList';
import { usePipelinesStore } from '../../store/usePipelinesStore';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';

export function PipelinesModal() {
  const { open, view, editingId } = usePipelinesStore();
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;
  return (
    <div className={['screen', view === 'editor' && 'screen-full', skipAnim && 'screen-no-anim'].filter(Boolean).join(' ')}>
      {view === 'list' ? <PipelineList /> : <PipelineEditor key={editingId} editingId={editingId} />}
    </div>
  );
}
