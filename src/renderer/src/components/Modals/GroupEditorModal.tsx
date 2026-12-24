// GroupEditorModal.tsx — the form for a new or a saved group: its name,
// schedule and snippets. A dialog, so it lies over whatever screen it was
// opened from (store/useGroupsStore.ts).
import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Group } from '@shared/types';
import { newId } from '../../lib/utils';
import { NO_NAME } from '../../lib/pipelineText';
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
import { CopyableId } from './CopyableId';
import { ScheduleRow } from './ScheduleRow';

// GroupSchema (@shared/types/group.ts) cuts anything beyond these silently.
const GROUP_LIMITS = { name: 100, description: 500, snippets: 200 };

async function saveGroupList(groups: Group[]): Promise<void> {
  state.groups = await window.electronAPI.saveGroups(groups);
  bumpSnippetsVersion();
}

/** The form itself. Mounted only while the editor is open and keyed by group, so every field starts from the group it's for. */
function GroupEditorForm({ editingId }: { editingId: string | null }) {
  const { confirmDiscard } = useGroupsStore();
  const editingGroup = editingId ? state.groups.find((g) => g.id === editingId) : null;
  const [name, setName] = useState(editingGroup?.name || '');
  const [description, setDescription] = useState(editingGroup?.description || '');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(editingGroup ? editingGroup.snippetIds : []));
  const saveOnce = useSaveOnce();
  const [schedule, setSchedule] = useState<ScheduleFields>(() => scheduleFieldsFrom(editingGroup?.schedule));
  const [showErrors, setShowErrors] = useState(false); // only once Save was refused, not while typing the first time
  const changeSchedule = (patch: Partial<ScheduleFields>) => setSchedule((s) => ({ ...s, ...patch }));

  const current = JSON.stringify([name, description, [...selectedIds].sort(), schedule]);
  const currentRef = useRef(current);
  currentRef.current = current;
  useEffect(() => {
    const untouched = currentRef.current;
    return groupEditorGuard.watch(() => currentRef.current !== untouched);
  }, []);

  const { snippets } = state;
  // Ids of deleted snippets stay in a group until it's saved again. They have
  // no row here, so counting them made "3 selected" out of two checked boxes.
  const selectedCount = snippets.filter((s) => selectedIds.has(s.id)).length;

  const nameError = tooLongMessage(name.trim(), GROUP_LIMITS.name);
  const descriptionError = tooLongMessage(description.trim(), GROUP_LIMITS.description);
  const membersError =
    selectedCount === 0 ? 'Choose at least one snippet'
    : selectedCount > GROUP_LIMITS.snippets ? `Too many: ${selectedCount} snippets, the limit is ${GROUP_LIMITS.snippets}`
    : null;
  const scheduleError = schedule.scheduleEnabled ? scheduleProblem(schedule) : null;
  const shown = (message: string | null) => (showErrors ? message : null);
  const field = (id: string, message: string | null) => {
    const wrong = shown(message) !== null;
    return { id, className: 'field-input', 'aria-invalid': wrong || undefined, 'aria-describedby': wrong ? `${id}-error` : undefined };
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
      setTimeout(() => { // once the errors are drawn
        document.querySelector('.group-editor .field-error')?.scrollIntoView({ block: 'nearest' });
        document.querySelector<HTMLElement>('.group-editor [aria-invalid="true"]')?.focus();
      }, 0);
      return;
    }
    const finalName = name.trim() || 'Untitled group';
    const finalDescription = description.trim();
    const snippetIds = Array.from(selectedIds).filter((sid) => snippets.some((s) => s.id === sid));
    const id = editingId || newId('grp');
    // The list as it is now, not as it was when this form was last drawn: a
    // scheduled run updates its stats meanwhile, and saving must keep them.
    const latest = state.groups;
    const existing = latest.find((g) => g.id === id);
    const group: Group = { id, name: finalName, description: finalDescription, snippetIds, runCount: existing?.runCount ?? 0, lastRunAt: existing?.lastRunAt ?? null, schedule: buildSchedule(schedule, existing?.schedule ?? null, existing?.schedule?.paramValues ?? null) };
    await saveGroupList(existing ? latest.map((g) => (g.id === id ? group : g)) : [...latest, group]);
    showToast(`Saved group “${finalName}”`);
    closeGroupEditorNow();
  }

  async function remove() {
    const latest = state.groups;
    const index = latest.findIndex((g) => g.id === editingId);
    if (index < 0) return;
    const removed = latest[index];
    await saveGroupList(latest.filter((g) => g !== removed));
    closeGroupEditorNow();
    // The same way back a deleted snippet has (Card.tsx).
    showToast(`Deleted group “${removed.name || NO_NAME.group}”`, 'info', 'Undo', () => {
      const now = state.groups;
      void saveOnce(() => saveGroupList([...now.slice(0, index), removed, ...now.slice(index)]));
    });
  }

  return (
    <>
      <Dialog labelledBy="groupEditorTitle" className="modal modal-wide group-editor" initialFocus="#groupNameInput" onRequestClose={closeGroupEditor}>
        <div className="modal-title-row">
          <h2 id="groupEditorTitle">{editingGroup ? 'Edit group' : 'New group'}</h2>
          {editingGroup && (
            <>
              <span className="field-hint cut" data-tip-cut="">{editingGroup.name}</span>
              <span className="spacer" />
              <CopyableId id={editingGroup.id} what="Group" />
            </>
          )}
        </div>

        <div className="group-fields">
          <div>
            <label className="field-label" htmlFor="groupNameInput">Name</label>
            <input type="text" {...field('groupNameInput', nameError)} placeholder="Morning checks" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            <FieldError id="groupNameInput" message={shown(nameError)} />
          </div>
          <div>
            <label className="field-label" htmlFor="groupDescriptionInput">Description, optional</label>
            {/* Several lines are allowed, but one is the usual case: it grows with the text. */}
            <textarea rows={1} {...field('groupDescriptionInput', descriptionError)} placeholder="What it is for" value={description} onChange={(e) => setDescription(e.target.value)} />
            <FieldError id="groupDescriptionInput" message={shown(descriptionError)} />
          </div>
        </div>

        <div className="group-schedule">
          <ScheduleRow fieldId="groupSchedule" fields={schedule} onChange={changeSchedule} invalid={shown(scheduleError?.message ?? null) !== null} />
        </div>
        <FieldError id="groupSchedule" message={shown(scheduleError?.message ?? null)} />
        {schedule.scheduleEnabled && <p className="field-hint">A scheduled run can’t ask for values. It takes each {'{{placeholder}}'} from the variable of the same name.</p>}

        <div className="group-snippets-label">
          <span className="field-label">Snippets</span>
          <span className="field-hint">{selectedCount} selected</span>
          <FieldError id="groupMembers" message={shown(membersError)} />
        </div>
        <SnippetMultiPickerList items={snippetPickerItems(snippets)} selectedIds={selectedIds} onToggle={toggleSnippet} />

        <div className="modal-actions">
          {editingGroup && (
            <div className="modal-actions-left">
              <button type="button" className="btn btn-danger" onClick={() => saveOnce(remove)}><Trash2 /><span>Delete group</span></button>
            </div>
          )}
          <button type="button" className="btn" onClick={closeGroupEditor}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => saveOnce(save)}>Save group</button>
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
