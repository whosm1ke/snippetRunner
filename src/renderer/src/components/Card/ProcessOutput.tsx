// ProcessOutput.tsx — the live output of a background process. The status is
// ordinary React; the text is not: a dev server can print hundreds of lines
// a second, so lib/processEngine.ts adds them to the page itself, and
// nothing in here may render children into .card-output-body.
import { useLayoutEffect, useRef } from 'react';
import { Square } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { OutputPanel } from './OutputPanel';
import { STATUS_VIEW, attachOutput, stopBackground } from '../../lib/processEngine';
import { bumpSnippetsVersion } from '../../store/useSnippetsVersion';
import type { RunningProcessEntry } from '../../../modules/state';

export function ProcessOutput({ snippet, entry }: { snippet: Snippet; entry: RunningProcessEntry }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => attachOutput(snippet.id, bodyRef.current!), [snippet.id]);
  const view = STATUS_VIEW[entry.status];
  return (
    <OutputPanel
      status={view.state}
      text={view.text}
      note={entry.note || view.note}
      copyText={entry.outputBuffer}
      takeReveal={() => {
        const { reveal } = entry;
        entry.reveal = false;
        return reveal;
      }}
      onClose={() => {
        entry.outputClosed = true;
        bumpSnippetsVersion();
      }}
      actions={entry.status === 'restarting' && (
        <button type="button" className="btn" onClick={() => void stopBackground(snippet)}><Square fill="currentColor" stroke="none" /><span>Stop</span></button>
      )}
    >
      <div className="card-output-body" ref={bodyRef} tabIndex={0} role="region" aria-label="Output" />
    </OutputPanel>
  );
}
