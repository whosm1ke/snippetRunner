// Screen.tsx — the frame of a screen that replaces the list: the way back,
// its name with a short note, its own buttons, and the content as `children`.
import type { ReactNode, Ref } from 'react';
import { ArrowLeft } from 'lucide-react';
import { IconButton } from '../shared/IconButton';

interface ScreenProps {
  title: string;
  /** One short line next to the title: what this screen is about, or how much is on it. */
  note?: string;
  /** From lib/screenAnimation.ts. */
  skipAnim: boolean;
  onBack: () => void;
  actions?: ReactNode;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
}

export function Screen({ title, note, skipAnim, onBack, actions, children, ref }: ScreenProps) {
  return (
    // tabIndex -1, as in Dialog.tsx: a click on plain text keeps the focus in here
    <section ref={ref} className={skipAnim ? 'screen screen-no-anim' : 'screen'} aria-label={title} tabIndex={-1}>
      <header className="screen-header">
        <IconButton label="Back" hint="Back (Esc)" onClick={onBack}><ArrowLeft /></IconButton>
        <div className="screen-header-title">
          <h2>{title}</h2>
          <span className="field-hint" data-tip-cut="" role="status">{note}</span>
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}
