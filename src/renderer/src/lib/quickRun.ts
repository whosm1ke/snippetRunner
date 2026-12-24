// quickRun.ts — "run this snippet right now" from somewhere that isn't its
// card: ScheduleModal.tsx's "Run now" and CommandPaletteModal.tsx's
// Enter-to-run. The run itself is the card's own (output, chain, captures
// and counters included — it is all there on the card afterwards); this only
// adds toasts, since the card may not be in view. A parameterized snippet
// has nowhere to collect its values here, so it opens the editor instead.
import type { Snippet } from '@shared/types';
import { snippetPlaceholders } from './utils';
import { showToast } from './toast';
import { isRunInProgress, runSnippet } from './runEngine';
import { isProcessRunning, startBackground } from './processEngine';
import { openModal } from '../store/useEditorStore';

export async function quickRunSnippet(snippet: Snippet): Promise<void> {
  if (isRunInProgress(snippet.id) || isProcessRunning(snippet.id)) {
    showToast(`"${snippet.name}" is already running`);
    return;
  }
  if (snippetPlaceholders(snippet).length > 0) {
    showToast('This snippet needs input — open it to fill in its parameters first', 'error');
    openModal(snippet);
    return;
  }
  if (snippet.background) {
    showToast(`Starting "${snippet.name}" in the background…`);
    await startBackground(snippet, null);
    return;
  }
  showToast(`Running "${snippet.name}"…`);
  const outcome = await runSnippet(snippet);
  if (!outcome) return;
  if (outcome.success) showToast(`"${snippet.name}" finished successfully`);
  else showToast(`"${snippet.name}" failed: ${outcome.statusText}. Its output is on the snippet's card.`, 'error');
}
