// CopyButton.tsx — copies `text` and says so on the button itself.
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { IconButton } from './IconButton';

interface CopyButtonProps {
  label: string;
  text: string;
  hint?: string;
  className?: string;
}

export function CopyButton({ label, text, hint, className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await window.electronAPI.copyText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }
  return <IconButton label={copied ? 'Copied' : label} hint={copied ? undefined : hint} className={className} onClick={() => void copy()}>{copied ? <Check /> : <Copy />}</IconButton>;
}
