// CardActions.tsx — everything that can be done with one snippet. The
// selected row shows the buttons with their names, a row under the pointer
// shows the same ones as icons over its right end: any action is one click
// away on any row, without selecting it first.
import { useState } from 'react';
import { Check, ChevronDown, Copy, CopyPlus, Folder, Info, Pencil, Play, RotateCcw, Square, Star, Terminal, Trash2 } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { IconButton } from '../shared/IconButton';
import { CopyAsDropdown } from './CopyAsDropdown';
import { runFromCard } from '../../lib/cardActions';
import { copyCommand, duplicateWithToast, openInTerminal, openWorkingFolder, removeSnippet } from '../../lib/snippetCommands';
import { isProcessRunning, restartBackground, showsProcess, stopBackground } from '../../lib/processEngine';
import { isRunInProgress } from '../../lib/runEngine';
import { togglePin } from '../../lib/snippetsStore';
import { openModal } from '../../store/useEditorStore';
import { openDetails } from '../../store/useDetailsStore';

function useCopied(snippet: Snippet): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  return [copied, () => {
    void copyCommand(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }];
}

function RunButton({ snippet }: { snippet: Snippet }) {
  if (showsProcess(snippet)) {
    const running = isProcessRunning(snippet.id);
    return running ? (
      <>
        <button type="button" className="btn btn-outline bg-startstop-btn" onClick={() => void stopBackground(snippet)}><Square fill="currentColor" stroke="none" /><span>Stop</span></button>
        <button type="button" className="btn bg-restart-btn" aria-label="Restart" data-tip="Restart" onClick={() => void restartBackground(snippet)}><RotateCcw /><span>Restart</span></button>
      </>
    ) : (
      <button type="button" className="btn btn-primary bg-startstop-btn" onClick={() => void runFromCard(snippet)}><Play fill="currentColor" stroke="none" /><span>Start</span><span className="key" aria-hidden="true">↵</span></button>
    );
  }
  const running = isRunInProgress(snippet.id);
  return (
    <button type="button" className="btn btn-primary card-run-btn" aria-disabled={running} onClick={() => void runFromCard(snippet)}>
      {!running && <Play fill="currentColor" stroke="none" />}
      <span>{running ? 'Running…' : 'Run'}</span>
      {!running && <span className="key" aria-hidden="true">↵</span>}
    </button>
  );
}

export function CardActions({ snippet }: { snippet: Snippet }) {
  const [copied, copy] = useCopied(snippet);
  return (
    // Selecting a row moves the ones below it, so the second click of a
    // double click can land on a button that wasn't there a moment ago.
    <div className="card-actions" onClickCapture={(e) => { if (e.detail > 1) e.stopPropagation(); }}>
      <RunButton snippet={snippet} />
      <span className="copy-split">
        <button type="button" className="btn copy-btn" aria-label={copied ? 'Copied' : 'Copy'} data-tip="Copy (Ctrl C)" onClick={copy}>{copied ? <Check /> : <Copy />}<span>{copied ? 'Copied' : 'Copy'}</span><span className="key wide-only" aria-hidden="true">Ctrl C</span></button>
        <CopyAsDropdown snippet={snippet}><IconButton label="Copy as…" className="copy-caret-btn"><ChevronDown /></IconButton></CopyAsDropdown>
      </span>
      <button type="button" className="btn edit-btn" aria-label="Edit" data-tip="Edit" onClick={() => openModal(snippet)}><Pencil /><span className="wide-only">Edit</span></button>
      <button type="button" className="btn duplicate-btn" aria-label="Duplicate" data-tip="Duplicate (Ctrl D)" onClick={() => void duplicateWithToast(snippet)}><CopyPlus /><span className="wide-only">Duplicate</span></button>
      <span className="spacer" />
      <IconButton label="Open in terminal" className="terminal-btn" onClick={() => void openInTerminal(snippet)}><Terminal /></IconButton>
      {snippet.cwd && <IconButton label="Open folder" hint={`Open ${snippet.cwd}`} className="open-folder-btn" onClick={() => void openWorkingFolder(snippet)}><Folder /></IconButton>}
      <IconButton label="Details" className="details-btn" onClick={() => openDetails(snippet)}><Info /></IconButton>
      <PinButton snippet={snippet} />
      <IconButton label="Delete" className="delete-btn icon-btn-danger" onClick={() => void removeSnippet(snippet)}><Trash2 /></IconButton>
    </div>
  );
}

function PinButton({ snippet }: { snippet: Snippet }) {
  return (
    <IconButton label={snippet.pinned ? 'Unpin' : 'Pin to top'} className={snippet.pinned ? 'pin-btn pinned' : 'pin-btn'} onClick={() => void togglePin(snippet.id)}>
      <Star fill={snippet.pinned ? 'currentColor' : 'none'} />
    </IconButton>
  );
}

/** `onMenu` reports whether "Copy as…" is open: the row has to keep these buttons for as long, or the menu would lose what it hangs on. */
export function HoverActions({ snippet, onMenu }: { snippet: Snippet; onMenu: (open: boolean) => void }) {
  const [copied, copy] = useCopied(snippet);
  const process = showsProcess(snippet);
  const running = process ? isProcessRunning(snippet.id) : isRunInProgress(snippet.id);
  return (
    <span className="card-hover-actions" onClick={(e) => e.stopPropagation()}>
      {process && running ? (
        <IconButton label="Stop" className="bg-startstop-btn" onClick={() => void stopBackground(snippet)}><Square fill="currentColor" stroke="none" /></IconButton>
      ) : (
        <IconButton label={process ? 'Start' : 'Run'} className={process ? 'bg-startstop-btn' : 'card-run-btn'} disabled={running} onClick={(e) => { if (e.detail <= 1) void runFromCard(snippet); }}><Play fill="currentColor" stroke="none" /></IconButton>
      )}
      <IconButton label={copied ? 'Copied' : 'Copy'} onClick={copy}>{copied ? <Check /> : <Copy />}</IconButton>
      <CopyAsDropdown snippet={snippet} onOpenChange={onMenu}><IconButton label="Copy as…" className="copy-caret-btn"><ChevronDown /></IconButton></CopyAsDropdown>
      <IconButton label="Edit" className="edit-btn" onClick={() => openModal(snippet)}><Pencil /></IconButton>
      <IconButton label="Duplicate" className="duplicate-btn" onClick={() => void duplicateWithToast(snippet)}><CopyPlus /></IconButton>
      <IconButton label="Open in terminal" className="terminal-btn" onClick={() => void openInTerminal(snippet)}><Terminal /></IconButton>
      {snippet.cwd && <IconButton label="Open folder" hint={`Open ${snippet.cwd}`} className="open-folder-btn" onClick={() => void openWorkingFolder(snippet)}><Folder /></IconButton>}
      <IconButton label="Details" className="details-btn" onClick={() => openDetails(snippet)}><Info /></IconButton>
      <PinButton snippet={snippet} />
      <IconButton label="Delete" className="delete-btn icon-btn-danger" onClick={() => void removeSnippet(snippet)}><Trash2 /></IconButton>
    </span>
  );
}
