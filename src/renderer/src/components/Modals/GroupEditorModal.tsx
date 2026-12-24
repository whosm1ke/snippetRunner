// GroupEditorModal.tsx — the Add/Edit-group form, split out of
// GroupsModal.tsx (which now only ever shows the groups list) into its own
// `.modal` — same reasoning EditorModal.tsx (the snippet editor) already
// gets one: a focused editing task, not a browsable screen, and a `.modal`
// layers cleanly above whatever's already open instead of needing to close
// and reopen it. See useGroupsStore.ts's own header comment for the
// Details-modal-over-modal exception and how it's handled.
import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Snippet, Group, ScheduleType } from '@shared/types';
import { VALID_SCHEDULE_TYPES } from '@shared/types';
import { newId } from '../../lib/utils';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { SnippetMultiPickerList, snippetPickerItems } from '../shared/SnippetPicker';
import { showToast } from '../../lib/toast';
import { bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { useSaveOnce } from '../shared/useSaveOnce';
import { useGroupsStore, closeGroupEditor, closeGroupEditorNow, keepEditingGroup, groupEditorGuard } from '../../store/useGroupsStore';
import { state } from '../../../modules/state';

/** The form itself. Mounted only while the editor is open and keyed by group, so every field starts from the group it's for. */
function GroupEditorForm({ editingId }: { editingId: string | null }) {
  const { confirmDiscard } = useGroupsStore();
  const editingGroup = editingId ? (state.groups as Group[]).find((g) => g.id === editingId) : null;
  const [name, setName] = useState(editingGroup?.name || '');
  const [description, setDescription] = useState(editingGroup?.description || '');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(editingGroup ? editingGroup.snippetIds : []));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const saveOnce = useSaveOnce();
  const [scheduleEnabled, setScheduleEnabled] = useState(Boolean(editingGroup?.schedule?.enabled));
  const [scheduleType, setScheduleType] = useState<ScheduleType>(editingGroup?.schedule?.type || 'interval');
  const [intervalMinutes, setIntervalMinutes] = useState(String(editingGroup?.schedule?.intervalMinutes || 60));
  const [dailyTime, setDailyTime] = useState(editingGroup?.schedule?.dailyTime || '09:00');
  const [cronExpr, setCronExpr] = useState(editingGroup?.schedule?.cronExpr || '*/15 * * * *');

  const current = JSON.stringify([name, description, [...selectedIds].sort(), scheduleEnabled, scheduleType, intervalMinutes, dailyTime, cronExpr]);
  const currentRef = useRef(current);
  currentRef.current = current;
  useEffect(() => {
    const untouched = currentRef.current;
    return groupEditorGuard.watch(() => currentRef.current !== untouched);
  }, []);

  const snippets = state.snippets as Snippet[];

  function toggleSnippet(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  }

  async function save() {
    const finalName = name.trim() || 'Untitled group';
    const finalDescription = description.trim();
    const snippetIds = Array.from(selectedIds);
    if (snippetIds.length === 0) {
      showToast('Pick at least one snippet for this group', 'error');
      return;
    }
    const id = editingId || newId('grp');
    // The list as it is now, not as it was when this form was last drawn: a
    // scheduled run updates its stats meanwhile, and saving must keep them.
    const latest = state.groups as Group[];
    const existing = latest.find((g) => g.id === id);
    const existingSchedule = existing?.schedule;
    const schedule = scheduleEnabled
      ? {
          enabled: true,
          type: scheduleType,
          intervalMinutes: Number(intervalMinutes) || 60,
          dailyTime: dailyTime || '09:00',
          cronExpr: cronExpr.trim() || '*/15 * * * *',
          lastRunAt: existingSchedule ? existingSchedule.lastRunAt : null,
          paramValues: existingSchedule ? existingSchedule.paramValues : null,
        }
      : null;
    const group: Group = { id, name: finalName, description: finalDescription, snippetIds, runCount: existing?.runCount ?? 0, lastRunAt: existing?.lastRunAt ?? null, schedule };
    state.groups = await window.electronAPI.saveGroups(existing ? latest.map((g) => (g.id === id ? group : g)) : [...latest, group]);
    bumpSnippetsVersion();
    showToast(`Saved group "${finalName}"`);
    closeGroupEditorNow();
  }

  async function remove() {
    const latest = state.groups as Group[];
    const removed = latest.find((g) => g.id === editingId);
    if (!removed) return;
    state.groups = await window.electronAPI.saveGroups(latest.filter((g) => g !== removed));
    bumpSnippetsVersion();
    showToast(`Deleted group "${removed.name || '(untitled group)'}"`);
    closeGroupEditorNow();
  }

  return (
    <>
      <Dialog labelledBy="groupEditorTitle" className="modal modal-wide" initialFocus="#groupNameInput" onRequestClose={closeGroupEditor}>
        <div className="modal-title-row">
          <h2 id="groupEditorTitle">{editingGroup ? 'Edit group' : 'New group'}</h2>
          <button type="button" className={'btn btn-small' + (scheduleEnabled ? ' active' : '')} title="Schedule" onClick={() => setSettingsOpen((v) => !v)}>
            <SlidersHorizontal size={12} />
            <span>Schedule</span>
          </button>
        </div>

        {settingsOpen && (
          <div className="schedule-settings-panel schedule-settings-panel-inset">
            <label className="checkbox-row" htmlFor="groupScheduleToggle">
              <input type="checkbox" id="groupScheduleToggle" checked={scheduleEnabled} onChange={(e) => setScheduleEnabled(e.target.checked)} />
              <span>Run every snippet in this group on a schedule</span>
            </label>
            {scheduleEnabled && (
              <div>
                <div className="segmented">
                  {(['interval', 'daily', 'cron'] as ScheduleType[]).filter((t) => (VALID_SCHEDULE_TYPES as readonly string[]).includes(t)).map((t) => (
                    <button type="button" key={t} className={'segmented-btn' + (scheduleType === t ? ' active' : '')} onClick={() => setScheduleType(t)}>
                      {t === 'interval' ? 'Every N minutes' : t === 'daily' ? 'Daily at' : 'Cron'}
                    </button>
                  ))}
                </div>
                {scheduleType === 'interval' && (
                  <div className="schedule-field-row">
                    <input type="number" className="field-input" min={1} value={intervalMinutes} onChange={(e) => setIntervalMinutes(e.target.value)} />
                    <span className="field-hint">minutes</span>
                  </div>
                )}
                {scheduleType === 'daily' && (
                  <div className="schedule-field-row">
                    <input type="time" className="field-input" value={dailyTime} onChange={(e) => setDailyTime(e.target.value)} />
                  </div>
                )}
                {scheduleType === 'cron' && (
                  <div className="schedule-field-row">
                    <input type="text" className="field-input" placeholder="*/15 * * * *" value={cronExpr} onChange={(e) => setCronExpr(e.target.value)} />
                  </div>
                )}
                <p className="field-hint">
                  A {'{{placeholder}}'} in any member snippet resolves against a saved global variable — there's nowhere to prompt for a value on a schedule.
                </p>
              </div>
            )}
          </div>
        )}

        <label className="field-label" htmlFor="groupNameInput">Name</label>
        <input type="text" id="groupNameInput" className="field-input" placeholder="e.g. Morning setup" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />

        <label className="field-label" htmlFor="groupDescriptionInput" title="Optional">
          Description
        </label>
        <textarea id="groupDescriptionInput" className="field-textarea" rows={2} placeholder="What this group is for, when to run it…" value={description} onChange={(e) => setDescription(e.target.value)} />

        {editingGroup && (
          <>
            <label className="field-label">Group ID</label>
            <button
              type="button"
              className="details-link-btn"
              title="Copy — needed for an external trigger URL (Settings → Triggers → POST .../run-group/<groupId>)"
              onClick={async () => {
                await window.electronAPI.copyText(editingGroup.id);
                showToast('Group ID copied');
              }}
            >
              {editingGroup.id}
            </button>
          </>
        )}

        <label className="field-label">
          Snippets in this group
          <span className="field-label-count">{selectedIds.size} selected</span>
        </label>
        <SnippetMultiPickerList items={snippetPickerItems(snippets)} selectedIds={selectedIds} onToggle={toggleSnippet} />

        <div className="modal-actions modal-actions-left">
          {editingGroup ? (
            <button type="button" className="btn btn-ghost btn-danger" onClick={() => saveOnce(remove)}>
              Delete group
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-primary" onClick={() => saveOnce(save)}>
            Save group
          </button>
        </div>
      </Dialog>
      {confirmDiscard && <DiscardChangesDialog onDiscard={closeGroupEditorNow} onKeep={keepEditingGroup} />}
    </>
  );
}

export function GroupEditorModal() {
  const { editorOpen, editingId } = useGroupsStore();
  return editorOpen ? <GroupEditorForm key={editingId ?? 'new'} editingId={editingId} /> : null;
}
