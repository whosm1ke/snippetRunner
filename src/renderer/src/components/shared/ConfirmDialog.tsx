// ConfirmDialog.tsx — the small "are you sure" shown before something the
// user typed or saved is thrown away for good. Not a guard on running
// commands: there is deliberately none (see CLAUDE.md).
import { Dialog } from './Dialog';

interface ConfirmDialogProps {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Render it next to the dialog it belongs to, never inside: a `.modal` is a containing block for `position: fixed`. */
export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <Dialog role="alertdialog" labelledBy="confirmTitle" className="modal modal-confirm" initialFocus=".confirm-cancel" onRequestClose={onCancel} onEscape={onCancel}>
      <h2 id="confirmTitle">{title}</h2>
      <p className="field-hint form-note">{text}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost confirm-cancel" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

/** The one wording every form uses for "you have unsaved edits". */
export function DiscardChangesDialog({ onDiscard, onKeep }: { onDiscard: () => void; onKeep: () => void }) {
  return (
    <ConfirmDialog
      title="Discard your changes?"
      text="What you typed in this form has not been saved."
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      onConfirm={onDiscard}
      onCancel={onKeep}
    />
  );
}
