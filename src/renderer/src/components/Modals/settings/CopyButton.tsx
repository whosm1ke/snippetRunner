// CopyButton.tsx — copies `text` and says so on the button itself.
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { IconButton } from '../../shared/IconButton';

export function CopyButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await window.electronAPI.copyText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }
  return <IconButton label={copied ? 'Copied' : label} onClick={() => void copy()}>{copied ? <Check /> : <Copy />}</IconButton>;
}
