// GroupsModal.tsx — named, saved sets of snippets ("groups") run together
// on demand. Renders as a full-window "screen" (see style.css's `.screen`
// section) rather than a small centered `.modal` dialog — replaces the
// snippet list for as long as it's open, with its own header Back button
// rather than a dimmed-backdrop dialog you click outside of to dismiss.
// Kept the component/file name (not renamed to GroupsScreen.tsx) to avoid
// unrelated import churn, even though it's no longer modal-shaped.
//
// Just the list view now — the editor moved out to its own GroupEditorModal.tsx
// (a `.modal`, opened via useGroupsStore.ts's openGroupEditor()) since a
// focused add/edit form doesn't need a full screen and layers more simply
// above whatever else is open. Still calls straight into batch-runner.js's
// openBatchConfig (not yet ported) to actually run a group — same as the
// original.
import { ArrowLeft, Play, Pencil, Layers, Copy, Clock, Info } from 'lucide-react';
import type { Snippet, Group } from '@shared/types';
import { snippetIcon, newId, tagColors, timeAgo } from '../../lib/utils';
import { InfoHint } from '../shared/InfoHint';
import { showToast } from '../../lib/toast';
import { useSnippetsVersion, bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { useGroupsStore, closeGroups, openGroupEditor } from '../../store/useGroupsStore';
import { openGroupDetails } from '../../store/useGroupDetailsStore';
import { state } from '../../../modules/state';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { runGroup, useCountGroupRuns } from './runGroup';

async function duplicateGroup(group: Group) {
  const name = group.name || '(untitled group)';
  // "Never ran" would make the scheduler start the copy within seconds; its
  // first run belongs at the next slot instead (same as a duplicated snippet).
  const schedule = group.schedule && { ...group.schedule, lastRunAt: new Date().toISOString() };
  const copy: Group = { ...group, id: newId('grp'), name: `${name.slice(0, 95)} copy`, runCount: 0, lastRunAt: null, schedule };
  try {
    state.groups = await window.electronAPI.saveGroups([...(state.groups as Group[]), copy]);
    bumpSnippetsVersion();
    showToast(`Duplicated "${name}"`);
  } catch (err) {
    console.error('Duplicating a group failed:', err);
    showToast('Not duplicated: the groups file is read-only or in use. Try again in a moment.', 'error');
  }
}

// Cards show at most this many member chips before collapsing the rest
// into a "+N" chip — a group can hold far more snippets than fit on one
// card without this.
const MAX_MEMBER_CHIPS = 6;

function GroupCard({ group }: { group: Group }) {
  const snippets = state.snippets as Snippet[];
  const members = group.snippetIds.map((id) => snippets.find((s) => s.id === id)).filter((s): s is Snippet => Boolean(s));
  const validCount = members.length;
  // Groups don't carry their own icon/color in the data model — a
  // hash-derived badge (same function Card.tsx uses for tag colors) gives
  // each group a stable, distinct-enough look without adding a field.
  const colors = tagColors(group.name || group.id);

  return (
    <div className="group-card">
      <div className="group-card-top">
        <div className="group-card-icon" style={{ background: colors.bg, color: colors.fg }}>
          <Layers size={16} />
        </div>
        <div className="group-card-title-group">
          <div className="group-card-name">
            {group.name || '(untitled group)'}
            {group.schedule?.enabled && (
              <span className="schedule-badge" title="Runs automatically on a schedule">
                <Clock size={11} />
              </span>
            )}
          </div>
          <div className="group-card-meta">
            {validCount} snippet{validCount === 1 ? '' : 's'}
            {validCount < group.snippetIds.length ? ' · some deleted' : ''}
            {group.runCount > 0 ? ` · run ${group.runCount}× · ${timeAgo(group.lastRunAt)}` : ''}
          </div>
        </div>
      </div>
      {group.description && <div className="group-card-description">{group.description}</div>}
      {members.length > 0 && (
        <div className="group-card-members">
          {members.slice(0, MAX_MEMBER_CHIPS).map((s) => (
            <span key={s.id} className="group-card-member-chip" title={s.name}>
              <span className="group-card-member-chip-icon">{snippetIcon(s)}</span>
              <span className="group-card-member-chip-name">{s.name}</span>
            </span>
          ))}
          {members.length > MAX_MEMBER_CHIPS && (
            <span className="group-card-member-chip group-card-member-more">+{members.length - MAX_MEMBER_CHIPS} more</span>
          )}
        </div>
      )}
      <div className="group-card-actions">
        <button type="button" className="btn btn-small btn-primary" onClick={() => runGroup(group)}>
          <Play size={13} fill="currentColor" stroke="none" />
          <span>Run</span>
        </button>
        <button type="button" className="btn btn-small" onClick={() => openGroupEditor(group)}>
          <Pencil size={13} />
          <span>Edit</span>
        </button>
        <button type="button" className="btn btn-small btn-ghost" title="Duplicate group" onClick={() => duplicateGroup(group)}>
          <Copy size={13} />
        </button>
        <button type="button" className="btn btn-small btn-ghost" title="Details (ID, schedule, member snippet IDs)" onClick={() => openGroupDetails(group)}>
          <Info size={13} />
        </button>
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

  const groups = state.groups as Group[];

  return (
    <div className={'screen' + (skipAnim ? ' screen-no-anim' : '')}>
      <div className="screen-header">
        <button type="button" className="icon-btn" title="Back" onClick={closeGroups}>
          <ArrowLeft size={16} />
        </button>
        <div className="screen-header-title">
          <h2>
            Groups <InfoHint text="Save a set of snippets once, then run them all together anytime — no reselecting." />
          </h2>
        </div>
        <button type="button" className="btn btn-small" disabled={unreadable} onClick={() => openGroupEditor(null)}>
          + New group
        </button>
      </div>
      <div className="screen-body no-scrollbar">
        {unreadable ? (
          <div className="variables-empty">Your groups could not be read: the file is in use by another program or access is denied. Go back and open Groups again to retry.</div>
        ) : groups.length === 0 ? (
          <div className="variables-empty">No groups yet. Save a set of snippets once, then run them all together with one click.</div>
        ) : (
          <div className="groups-grid">
            {groups.map((g) => (
              <GroupCard key={g.id} group={g} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
