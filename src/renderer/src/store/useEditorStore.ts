// useEditorStore.ts — open/closed state + which snippet (if any) is being
// edited, for the Add/Edit snippet modal. Ported from modules/editor-modal.js.
// The form FIELD state itself lives inside EditorModal.tsx as local
// component state (resets from the target snippet each time the modal
// opens) — this store only tracks "is it open, and editing what."
import { create } from 'zustand';
import { emitEditorClosed } from '../lib/events';
import { createCloseGuard } from './closeGuard';

interface EditorState {
  open: boolean;
  editingId: string | null;
  focus: 'name' | 'folder'; // the field to start in
  confirmDiscard: boolean; // asked to close with unsaved edits — EditorModal.tsx shows the question
}

const useStore = create<EditorState>(() => ({ open: false, editingId: null, focus: 'name', confirmDiscard: false }));

export const editorGuard = createCloseGuard();

export function useEditorStore(): EditorState {
  return useStore();
}

/** Pass null to open in "new snippet" mode, or a snippet to edit it. */
export function openModal(snippetToEdit: { id: string } | null, focus: EditorState['focus'] = 'name'): void {
  useStore.setState({ open: true, focus, editingId: snippetToEdit ? snippetToEdit.id : null, confirmDiscard: false });
}

/** Back, Cancel, Escape: closes, unless that would lose something typed — then it asks first. */
export function closeModal(): void {
  if (editorGuard.hasUnsavedEdits()) useStore.setState({ confirmDiscard: true });
  else closeEditorNow();
}

export function keepEditing(): void {
  useStore.setState({ confirmDiscard: false });
}

/** Closes without asking — after a save, or once the user chose to discard. */
export function closeEditorNow(): void {
  useStore.setState({ open: false, editingId: null, confirmDiscard: false });
  emitEditorClosed();
}

export function isEditorOpen(): boolean {
  return useStore.getState().open;
}
