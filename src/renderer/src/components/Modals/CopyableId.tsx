// CopyableId.tsx — an id somebody needs outside the app (a trigger URL),
// with a button that copies it.
import { Copy } from 'lucide-react';
import { showToast } from '../../lib/toast';
import { IconButton } from '../shared/IconButton';

interface CopyableIdProps {
  id: string;
  what: 'Group' | 'Snippet';
  /** Only its beginning and end, where several stand in a list; the tooltip has all of it. */
  short?: boolean;
}

export function CopyableId({ id, what, short = false }: CopyableIdProps) {
  const label = `Copy ${what.toLowerCase()} ID`;
  return (
    <span className="copyable-id">
      <span className="mono cut" {...(short ? { 'data-tip': id } : { 'data-tip-cut': '' })}>{short && id.length > 14 ? `${id.slice(0, 5)}…${id.slice(-4)}` : id}</span>
      <IconButton
        label={label}
        hint={what === 'Group' ? `${label}, for a trigger URL: …/run-group/<id>` : undefined}
        onClick={async () => {
          await window.electronAPI.copyText(id);
          showToast(`${what} ID copied`);
        }}
      >
        <Copy />
      </IconButton>
    </span>
  );
}
