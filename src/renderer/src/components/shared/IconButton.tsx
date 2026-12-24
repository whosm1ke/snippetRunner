// IconButton.tsx — a button that is only an icon. `label` is what a screen
// reader says and what the tooltip shows (lib/tooltip.ts), so an icon can
// never end up without a name.
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  /** Tooltip text, if it should say more than the name. */
  hint?: string;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, hint, className, children, ...rest }: IconButtonProps) {
  return (
    <button type="button" aria-label={label} data-tip={hint ?? label} className={className ? `icon-btn ${className}` : 'icon-btn'} {...rest}>
      {children}
    </button>
  );
}
