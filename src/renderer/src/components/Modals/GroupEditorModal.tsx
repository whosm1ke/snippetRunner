// GroupEditorModal.tsx — the Add/Edit-group form, split out of
// GroupsModal.tsx (which now only ever shows the groups list) into its own
// `.modal` — same reasoning EditorModal.tsx (the snippet editor) already
// gets one: a focused editing task, not a browsable screen, and a `.modal`
// layers cleanly above whatever's already open instead of needing to close
// and reopen it. See useGroupsStore.ts's own header comment for the
// Details-modal-over-modal exception and how it's handled.
import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Snippet, Group } from '@shared/types';
import { VALID_SCHEDULE_TYPES } from '@shared/types';
import { newId } from '../../lib/utils';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { FieldError } from '../shared/FieldError';
import { buildSchedule, scheduleFieldsFrom, scheduleProblem, type ScheduleFields } from '../shared/scheduleForm';
import { SnippetMultiPickerList, snippetPickerItems } from '../shared/SnippetPicker';
import { showToast } from '../../lib/toast';
import { bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import { tooLongMessage } from '../shared/tooLong';
import { useSaveOnce } from '../shared/useSaveOnce';
import { useGroupsStore, closeGroupEditor, closeGroupEditorNow, keepEditingGroup, groupEditorGuard } from '../../store/useGroupsStore';
import { state } from '../../../modules/state';

// GroupSchema (@shared/types/group.ts) cuts anything beyond these silently.
const GROUP_LIMITS = { name: 100, description: 500, snippets: 200 };

async function saveGroupList(groups: Group[]): Promise<void> {
  state.groups = await window.electronAPI.saveGroups(groups);
  bumpSnippetsVersion();
}

/** The form itself. Mounted only while the editor is open and keyed by group, so every field starts from the group it's for. */
function GroupEditorForm({ editingId }: { editingId: string | null }) {
  const { confirmDiscard } = useGroupsStore();
  const editingGroup = editingId ? (state.groups as Group[]).find((g) => g.id === editingId) : null;
  const [name, setName] = useState(editingGroup?.name || '');
  const [description, setDescription] = useState(editingGroup?.description || '');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(editingGroup ? editingGroup.snippetIds : []));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const saveOnce = useSaveOnce();
  const [schedule, setSchedule] = useState<ScheduleFields>(() => scheduleFieldsFrom(editingGroup?.schedule));
  const [showErrors, setShowErrors] = useState(false); // only once Save was refused, not while typing the first time
  const { scheduleEnabled, scheduleType, intervalMinutes, dailyTime, cronExpr } = schedule;
  const changeSchedule = (patch: Partial<ScheduleFields>) => setSchedule((s) => ({ ...s, ...patch }));

  const current = JSON.stringify([name, description, [...selectedIds].sort(), schedule]);
  const currentRef = useRef(current);
  currentRef.current = current;
  useEffect(() => {
    const untouched = currentRef.current;
    return groupEditorGuard.watch(() => currentRef.current !== untouched);
  }, []);

  const snippets = state.snippets as Snippet[];
  // Ids of deleted snippets stay in a group until it's saved again. They have
  // no row here, so counting them made "3 selected" out of two checked boxes.
  const selectedCount = snippets.filter((s) => selectedIds.has(s.id)).length;

  const nameError = tooLongMessage(name.trim(), GROUP_LIMITS.name);
  const descriptionError = tooLongMessage(description.trim(), GROUP_LIMITS.description);
  const membersError =
    selectedCount === 0 ? 'Pick at least one snippet for this group'
    : selectedCount > GROUP_LIMITS.snippets ? `Too many: ${selectedCount} snippets, the limit is ${GROUP_LIMITS.snippets}`
    : null;
  const scheduleError = scheduleEnabled ? scheduleProblem(schedule) : null;
  const shown = (message: string | null) => (showErrors ? message : null);
  const field = (id: string, message: string | null, className = 'field-input') => {
    const wrong = shown(message);
    return { id, className: className + (wrong ? ' field-invalid' : ''), 'aria-invalid': wrong ? true : undefined, 'aria-describedby': wrong ? `${id}-error` : undefined };
  };

  function toggleSnippet(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  }

  async function save() {
    if (nameError || descriptionError || membersError || scheduleError) {
      setShowErrors(true);
      if (scheduleError) setSettingsOpen(true); // its field may be folded away
      setTimeout(() => document.querySelector<HTMLElement>('.modal [aria-invalid="true"]')?.focus(), 0); // once the errors are drawn
      return;
    }
    const finalName = name.trim() || 'Untitled group';
    const finalDescription = description.trim();
    const snippetIds = Array.from(selectedIds).filter((sid) => snippets.some((s) => s.id === sid));
    const id = editingId || newId('grp');
    // The list as it is now, not as it was when this form was last drawn: a
    // scheduled run updates its stats meanwhile, and saving must keep them.
    const latest = state.groups as Group[];
    const existing = latest.find((g) => g.id === id);
    const group: Group = { id, name: finalName, description: finalDescription, snippetIds, runCount: existing?.runCount ?? 0, lastRunAt: existing?.lastRunAt ?? null, schedule: buildSchedule(schedule, existing?.schedule ?? null, existing?.schedule?.paramValues ?? null) };
    await saveGroupList(existing ? latest.map((g) => (g.id === id ? group : g)) : [...latest, group]);
    showToast(`Saved group "${finalName}"`);
    closeGroupEditorNow();
  }

  async function remove() {
    const latest = state.groups as Group[];
    const index = latest.findIndex((g) => g.id === editingId);
    if (index < 0) return;
    const removed = latest[index];
    await saveGroupList(latest.filter((g) => g !== removed));
    closeGroupEditorNow();
    // The same way back a deleted snippet has (Card.tsx).
    showToast(`Deleted group "${removed.name || '(untitled group)'}"`, 'info', 'Undo', () => {
      const now = state.groups as Group[];
      void saveOnce(() => saveGroupList([...now.slice(0, index), removed, ...now.slice(index)]));
    });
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
              <input type="checkbox" id="groupScheduleToggle" checked={scheduleEnabled} onChange={(e) => changeSchedule({ scheduleEnabled: e.target.checked })} />
              <span>Run every snippet in this group on a schedule</span>
            </label>
            {scheduleEnabled && (
              <div>
                <div className="segmented">
                  {VALID_SCHEDULE_TYPES.map((t) => (
                    <button type="button" key={t} className={'segmented-btn' + (scheduleType === t ? ' active' : '')} aria-pressed={scheduleType === t} onClick={() => changeSchedule({ scheduleType: t })}>
                      {t === 'interval' ? 'Every N minutes' : t === 'daily' ? 'Daily at' : 'Cron'}
                    </button>
                  ))}
                </div>
                {scheduleType === 'interval' && (
                  <div className="schedule-field-row">
                    <input type="number" {...field('groupInterval', scheduleError?.message ?? null)} aria-label="Minutes between runs" min={1} value={intervalMinutes} onChange={(e) => changeSchedule({ intervalMinutes: e.target.value })} />
                    <span className="field-hint">minutes</span>
                  </div>
                )}
                {scheduleType === 'daily' && (
                  <div className="schedule-field-row">
                    <input type="time" {...field('groupDaily', scheduleError?.message ?? null)} aria-label="Time of day" value={dailyTime} onChange={(e) => changeSchedule({ dailyTime: e.target.value })} />
                  </div>
                )}
                {scheduleType === 'cron' && (
                  <div className="schedule-field-row">
                    <input type="text" {...field('groupCron', scheduleError?.message ?? null)} aria-label="Cron expression" placeholder="*/15 * * * *" value={cronExpr} onChange={(e) => changeSchedule({ cronExpr: e.target.value })} />
                  </div>
                )}
                <FieldError id={{ interval: 'groupInterval', daily: 'groupDaily', cron: 'groupCron' }[scheduleType]} message={shown(scheduleError?.message ?? null)} />
                <p className="field-hint">
                  A {'{{placeholder}}'} in any member snippet resolves against a saved global variable — there's nowhere to prompt for a value on a schedule.
                </p>
              </div>
            )}
          </div>
        )}

        <label className="field-label" htmlFor="groupNameInput">Name</label>
        <input type="text" {...field('groupNameInput', nameError)} placeholder="e.g. Morning setup" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        <FieldError id="groupNameInput" message={shown(nameError)} />

        <label className="field-label" htmlFor="groupDescriptionInput" title="Optional">
          Description
        </label>
        <textarea {...field('groupDescriptionInput', descriptionError, 'field-textarea')} rows={2} placeholder="What this group is for, when to run it…" value={description} onChange={(e) => setDescription(e.target.value)} />
        <FieldError id="groupDescriptionInput" message={shown(descriptionError)} />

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
          <span className="field-label-count">{selectedCount} selected</span>
        </label>
        <SnippetMultiPickerList items={snippetPickerItems(snippets)} selectedIds={selectedIds} onToggle={toggleSnippet} />
        <FieldError id="groupMembers" message={shown(membersError)} />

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
