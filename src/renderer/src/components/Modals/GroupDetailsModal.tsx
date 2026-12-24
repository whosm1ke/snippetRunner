// GroupDetailsModal.tsx — everything about one group in one place, to read:
// its own ID (an HTTP trigger's /run-group/<id> URL needs it), its schedule,
// how often it ran, and its snippets with their IDs.
import type { ReactNode } from 'react';
import { timeAgo, timeUntil } from '../../lib/utils';
import { NO_NAME } from '../../lib/pipelineText';
import { computeNextRun, scheduleDescription } from '../../lib/scheduleOverview';
import { useSnippetsVersion } from '../../store/useSnippetsVersion';
import { useGroupDetailsStore, closeGroupDetails } from '../../store/useGroupDetailsStore';
import { state } from '../../../modules/state';
import { Dialog } from '../shared/Dialog';
import { CopyableId } from './CopyableId';
import { groupMembers } from './runGroup';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <span className="fact-label">{label}</span>
      <span className="fact-value">{children}</span>
    </div>
  );
}

export function GroupDetailsModal() {
  useSnippetsVersion(); // redraws when a scheduled run changes the stats shown here
  const opened = useGroupDetailsStore().group;
  const group = opened && (state.groups.find((g) => g.id === opened.id) ?? opened);
  if (!group) return null;

  const members = groupMembers(group);
  const deleted = group.snippetIds.length - members.length;
  const schedule = group.schedule?.enabled ? group.schedule : null;
  const next = computeNextRun(schedule);
  const facts = schedule && [scheduleDescription(schedule), next ? timeUntil(next).replace(/^in /, 'next in ') : 'never comes up', schedule.lastRunAt && `last ${timeAgo(schedule.lastRunAt)}`];
  return (
    <Dialog labelledBy="groupDetailsTitle" className="modal modal-list" onRequestClose={closeGroupDetails}>
      <div className="modal-title-row group-details-title">
        <h2 id="groupDetailsTitle">{group.name || NO_NAME.group}</h2>
        {group.description && <span className="field-hint">{group.description}</span>}
      </div>
      {facts && <Fact label="Schedule">{facts.filter(Boolean).join(', ')}</Fact>}
      <Fact label="Runs">{group.lastRunAt ? `${group.runCount}, last one ${timeAgo(group.lastRunAt)}` : group.runCount}</Fact>
      <Fact label="Group ID"><CopyableId id={group.id} what="Group" /></Fact>
      <div className="group-details-members">
        {members.map((s) => (
          <div className="group-details-member" key={s.id}>
            <strong className="cut" data-tip-cut="">{s.icon ? `${s.icon} ` : ''}{s.name || NO_NAME.snippet}</strong>
            <span className="field-hint cut">{s.tag}</span>
            <span className="spacer" />
            <CopyableId id={s.id} what="Snippet" short />
          </div>
        ))}
        {members.length === 0 && <p className="field-hint">No snippets left in this group.</p>}
        {members.length > 0 && deleted > 0 && <p className="field-hint">{deleted} more {deleted === 1 ? 'was' : 'were'} deleted from your library.</p>}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" onClick={closeGroupDetails}>Close</button>
      </div>
    </Dialog>
  );
}
