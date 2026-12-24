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
    <Dialog role="alertdialog" labelledBy="confirmTitle" describedBy="confirmText" className="modal modal-confirm" initialFocus=".confirm-cancel" onRequestClose={onCancel} onEscape={onCancel}>
      <h2 id="confirmTitle">{title}</h2>
      <p id="confirmText">{text}</p>
      {/* The way back is the main button, last and focused: Enter never throws anything away. */}
      <div className="modal-actions">
        <button type="button" className="btn btn-danger" onClick={onConfirm}>{confirmLabel}</button>
        <button type="button" className="btn btn-primary confirm-cancel" onClick={onCancel}>{cancelLabel}</button>
      </div>
    </Dialog>
  );
}

/** The one question every form asks before unsaved edits are lost. `text` can name them. */
export function DiscardChangesDialog({ text = 'What you typed in this form is not saved yet.', onDiscard, onKeep }: { text?: string; onDiscard: () => void; onKeep: () => void }) {
  return <ConfirmDialog title="Discard your changes?" text={text} confirmLabel="Discard" cancelLabel="Keep editing" onConfirm={onDiscard} onCancel={onKeep} />;
}
