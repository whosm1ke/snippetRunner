// cardActions.ts — "run this snippet's card": what the Run button, Enter, a
// digit, a favorite and the right-click menu all do. They used to find the
// card in the page and click its button, which ran whatever card happened to
// be there — after a filter change that hadn't been drawn yet, a different
// snippet. Working from the snippet itself can't miss.
import type { Snippet } from '@shared/types';
import { snippetPlaceholders } from './utils';
import { refreshComputedVariablesFor, syncVariablesFromValues } from './variables';
import { isRunInProgress, runSnippet } from './runEngine';
import { isProcessRunning, startBackground } from './processEngine';
import { closeParamForm, openParamForm, paramFormOf } from './paramForms';
import { showToast } from './toast';

const preparing = new Set<string>(); // waiting for computed variables before their form opens

export async function runFromCard(snippet: Snippet): Promise<void> {
  if (isProcessRunning(snippet.id)) {
    showToast(`"${snippet.name}" is already running — press Stop on its card to end it`, 'info', undefined, undefined, { id: `running-${snippet.id}` });
    return;
  }
  if (isRunInProgress(snippet.id) || preparing.has(snippet.id)) return;

  const names = snippetPlaceholders(snippet);
  if (names.length === 0) {
    start(snippet, null);
    return;
  }
  if (!paramFormOf(snippet.id)) {
    preparing.add(snippet.id);
    try {
      await refreshComputedVariablesFor(names);
    } finally {
      preparing.delete(snippet.id);
    }
  }
  openParamForm(snippet.id);
}

/** The Run button of the card's own form. */
export function runWithValues(snippet: Snippet, values: Record<string, string>): void {
  if (isRunInProgress(snippet.id) || isProcessRunning(snippet.id)) return; // keep the form: the values are still needed once it's done
  closeParamForm(snippet.id);
  void syncVariablesFromValues(values);
  start(snippet, values);
}

function start(snippet: Snippet, values: Record<string, string> | null): void {
  if (snippet.background) void startBackground(snippet, values);
  else void runSnippet(snippet, values);
}
