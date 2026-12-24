// Dialog.tsx — the overlay + box every `.modal` and the history drawer share:
// closing on an overlay click, the dialog role, and keyboard focus
// (dialogFocus.ts). Escape is routed by lib/keyboard.ts, not here.
import { useRef, type MouseEvent, type ReactNode } from 'react';
import { useDialogFocus } from './dialogFocus';

/**
 * Overlay handlers that close only on a click that both started and ended on
 * the overlay. A plain onClick isn't enough: when you select text in a field
 * and let go outside the dialog, the browser sends the click to the nearest
 * common parent — the overlay — and the form was gone.
 */
function useOverlayPress(onPress: () => void) {
  const startedHere = useRef(false);
  const endedHere = useRef(false);
  const onOverlay = (e: MouseEvent) => e.target === e.currentTarget;
  return {
    onMouseDown: (e: MouseEvent) => { startedHere.current = onOverlay(e); },
    onMouseUp: (e: MouseEvent) => { endedHere.current = onOverlay(e); },
    onClick: (e: MouseEvent) => { if (onOverlay(e) && startedHere.current && endedHere.current) onPress(); },
  };
}

interface DialogProps {
  /** id of the element that names this dialog, normally its <h2>. */
  labelledBy?: string;
  /** Its name when nothing on screen says it. */
  label?: string;
  /** id of the text a screen reader reads out with the name: the question of a confirmation. */
  describedBy?: string;
  /** The user clicked outside. The caller decides whether that closes it. */
  onRequestClose: () => void;
  className?: string;
  overlayClassName?: string;
  role?: 'dialog' | 'alertdialog';
  initialFocus?: string;
  returnToSearch?: boolean;
  onEscape?: () => void;
  children: ReactNode;
}

export function Dialog({ labelledBy, label, describedBy, onRequestClose, className = 'modal', overlayClassName = 'modal-overlay', role = 'dialog', initialFocus, returnToSearch, onEscape, children }: DialogProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const overlay = useOverlayPress(onRequestClose);
  useDialogFocus(boxRef, { initialFocus, returnToSearch, onEscape });
  return (
    <div className={overlayClassName} {...overlay}>
      {/* tabIndex -1: a click on plain text inside keeps focus in the dialog instead of dropping it on <body> */}
      <div ref={boxRef} className={className} role={role} aria-modal="true" aria-labelledby={labelledBy} aria-label={label} aria-describedby={describedBy} tabIndex={-1}>
        {children}
      </div>
    </div>
  );
}
