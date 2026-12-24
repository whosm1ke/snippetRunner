// OutputPanel.tsx — the frame around a snippet's output: how it stands, what
// can be done with the text, and the text itself as `children`. Used for a
// one-shot run (RunOutput.tsx) and a background process (ProcessOutput.tsx).
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { RunState } from '../shared/StateIcon';
import { IconButton } from '../shared/IconButton';

interface OutputPanelProps {
  status: RunState;
  text: string;
  note: string;
  /** Empty while there is nothing to copy. */
  copyText: string;
  onClose: () => void;
  /** Returns true, once, when what it shows has just been asked for: the panel then scrolls into view. */
  takeReveal?: () => boolean;
  actions?: ReactNode;
  children?: ReactNode;
}

export function OutputPanel({ status, text, note, copyText, onClose, takeReveal, actions, children }: OutputPanelProps) {
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (takeReveal?.()) ref.current?.scrollIntoView({ block: 'nearest' });
  });

  async function copy() {
    await window.electronAPI.copyText(copyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1000);
  }

  return (
    <div className="card-output" ref={ref}>
      <div className="card-output-header" role="status">
        <strong className={`status-text ${status}`}>{text}</strong>
        <span className="status-note cut" data-tip-cut="">{note}</span>
        {actions}
        {copyText && (
          <IconButton label={copied ? 'Copied' : 'Copy output'} className="copy-output-btn" onClick={() => void copy()}>
            {copied ? <Check /> : <Copy />}
          </IconButton>
        )}
        <IconButton label="Close output" className="close-output-btn" onClick={onClose}><X /></IconButton>
      </div>
      {children}
    </div>
  );
}
