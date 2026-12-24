// snippetCommands.ts — what the buttons and the right-click menu of a
// snippet do besides running it, together with what the user is told about
// it. Shared, so the two can't come to differ.
import type { Snippet } from '@shared/types';
import { isProcessRunning, stopBackground } from './processEngine';
import { deleteSnippet, duplicateSnippet, setFolder, undoDelete } from './snippetsStore';
import { showSnippet } from './listView';
import { showToast } from './toast';
import { runnableTextOf } from './utils';

export function copyCommand(snippet: Snippet): Promise<unknown> {
  return window.electronAPI.copyText(runnableTextOf(snippet));
}

export async function openInTerminal(snippet: Snippet): Promise<void> {
  const res = await window.electronAPI.openTerminal({ command: runnableTextOf(snippet), cwd: snippet.cwd ?? undefined, shell: snippet.shell, ssh: snippet.ssh });
  if (!res.ok) showToast(res.error || 'Could not open a terminal', 'error');
}

export async function openWorkingFolder(snippet: Snippet): Promise<void> {
  const res = await window.electronAPI.openPath(snippet.cwd!);
  if (!res.ok) showToast(res.error || 'Could not open that folder', 'error');
}

/** Asks for the folder the snippet should run in, and keeps it. */
export async function chooseFolder(snippet: Snippet): Promise<void> {
  const picked = await window.electronAPI.pickRunFolder(snippet.cwd ?? undefined);
  if (!picked.ok) return;
  await setFolder(snippet.id, picked.path!);
  showToast(`“${snippet.name}” runs in ${picked.path} from now on`, 'success');
}

export async function duplicateWithToast(snippet: Snippet): Promise<void> {
  const copy = await duplicateSnippet(snippet.id);
  if (!copy) return;
  showSnippet(copy.id);
  showToast(`Duplicated “${snippet.name}”`, 'success');
}

export async function removeSnippet(snippet: Snippet): Promise<void> {
  // Once its row is gone nothing in the window could stop a process it left running.
  if (isProcessRunning(snippet.id)) await stopBackground(snippet);
  const result = await deleteSnippet(snippet.id);
  if (result) showToast(`Deleted “${result.removed.name}”`, 'success', 'Undo', () => undoDelete(result.removed, result.index));
}
