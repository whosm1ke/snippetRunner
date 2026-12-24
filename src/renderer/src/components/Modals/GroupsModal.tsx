// GroupsModal.tsx — the Groups screen: saved sets of snippets that run
// together. Editing one is a dialog of its own (GroupEditorModal.tsx).
import { ArrowLeft, ChevronDown, Clock, CopyPlus, Info, Layers, Pencil, Play, Plus, RotateCcw, TriangleAlert } from 'lucide-react';
import type { Group } from '@shared/types';
import { newId, timeAgo } from '../../lib/utils';
import { NO_NAME } from '../../lib/pipelineText';
import { scheduleDescription } from '../../lib/scheduleOverview';
import { showToast } from '../../lib/toast';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { useSnippetsVersion, bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { useGroupsStore, closeGroups, openGroupEditor, openGroups } from '../../store/useGroupsStore';
import { openGroupDetails } from '../../store/useGroupDetailsStore';
import { EmptyState } from '../shared/EmptyState';
import { IconButton } from '../shared/IconButton';
import { state } from '../../../modules/state';
import { groupMembers, runGroup, useCountGroupRuns } from './runGroup';

async function duplicateGroup(group: Group) {
  const name = group.name || NO_NAME.group;
  // "Never ran" would make the scheduler start the copy within seconds; its
  // first run belongs at the next slot instead (same as a duplicated snippet).
  const schedule = group.schedule && { ...group.schedule, lastRunAt: new Date().toISOString() };
  const copy: Group = { ...group, id: newId('grp'), name: `${name.slice(0, 95)} copy`, runCount: 0, lastRunAt: null, schedule };
  try {
    state.groups = await window.electronAPI.saveGroups([...state.groups, copy]);
    bumpSnippetsVersion();
    showToast(`Duplicated “${name}”`);
  } catch (err) {
    console.error('Duplicating a group failed:', err);
    showToast('Not duplicated: the groups file is read-only or in use. Try again in a moment.', 'error');
  }
}

/** A group can hold up to 200 snippets; the rest of them are in its details. */
const SHOWN_MEMBERS = 6;

function GroupRow({ group, first, last }: { group: Group; first: boolean; last: boolean }) {
  const name = group.name || NO_NAME.group;
  const members = groupMembers(group);
  const deleted = group.snippetIds.length - members.length;
  const more = members.length - SHOWN_MEMBERS;
  return (
    <div className={['rail-row entry', first && 'rail-first', last && 'rail-last'].filter(Boolean).join(' ')} role="group" aria-label={name}>
      <span className="rail-node"><Layers /></span>
      <div className="rail-main">
        <div className="entry-line">
          <strong className="entry-name cut" data-tip-cut="">{name}</strong>
          {group.schedule?.enabled && <span className="card-badge" role="img" aria-label="Runs on a schedule" data-tip={`Runs ${scheduleDescription(group.schedule)}`}><Clock /></span>}
          <span className="spacer" />
          <span className="entry-meta cut">{group.runCount > 0 ? `ran ${group.runCount === 1 ? 'once' : `${group.runCount} times`}, ${timeAgo(group.lastRunAt)}` : 'not run yet'}</span>
          <button type="button" className="btn entry-run" data-tip="Run all in the saved order" onClick={() => runGroup(group)}><Play fill="currentColor" stroke="none" /><span>Run</span></button>
          <IconButton label="Set order and run…" className="entry-run-more" onClick={() => runGroup(group, true)}><ChevronDown /></IconButton>
          <button type="button" className="btn icon-when-narrow" aria-label="Edit" data-tip="Edit" onClick={() => openGroupEditor(group)}><Pencil /><span>Edit</span></button>
          <IconButton label="Duplicate" onClick={() => void duplicateGroup(group)}><CopyPlus /></IconButton>
          <IconButton label="Details" hint="Details: ID, schedule, snippets and their IDs" onClick={() => openGroupDetails(group)}><Info /></IconButton>
        </div>
        {group.description && <p className="entry-text">{group.description}</p>}
        <div className="group-members">
          {members.slice(0, SHOWN_MEMBERS).map((s) => (
            <span key={s.id} className="group-member"><span className="cut" data-tip-cut="">{s.icon ? `${s.icon} ` : ''}{s.name}</span></span>
          ))}
          {more > 0 && <span className="field-hint">{more} more</span>}
          {deleted > 0 && <span className="field-hint">{deleted} deleted</span>}
          {group.snippetIds.length === 0 && <span className="field-hint">No snippets in it</span>}
        </div>
      </div>
    </div>
  );
}

export function GroupsModal() {
  useSnippetsVersion();
  useCountGroupRuns();
  const { open, unreadable } = useGroupsStore();
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  const { groups } = state;
  return (
    <div className={'screen' + (skipAnim ? ' screen-no-anim' : '')}>
      <div className="screen-header">
        <IconButton label="Back" onClick={closeGroups}><ArrowLeft /></IconButton>
        <div className="screen-header-title">
          <h2>Groups</h2>
          <span className="field-hint">Saved sets of snippets you run together</span>
        </div>
        <button type="button" className="btn btn-primary" disabled={unreadable} onClick={() => openGroupEditor(null)}><Plus /><span>New group</span></button>
      </div>
      <div className="screen-body">
        {unreadable ? (
          <EmptyState icon={<TriangleAlert size={26} />} title="Can’t read your groups right now" text="The file is in use by another program, or access to it is denied. Nothing was changed.">
            <button type="button" className="btn btn-outline" onClick={() => void openGroups()}><RotateCcw /><span>Try again</span></button>
          </EmptyState>
        ) : groups.length === 0 ? (
          <EmptyState icon={<Layers size={26} />} title="No groups yet" text="A group is a set you run again and again. If the next step should depend on how the last one ended, make a pipeline." />
        ) : (
          <div className="entries">
            {groups.map((g, i) => <GroupRow key={g.id} group={g} first={i === 0} last={i === groups.length - 1} />)}
          </div>
        )}
      </div>
    </div>
  );
}
