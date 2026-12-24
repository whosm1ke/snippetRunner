// useTemplateStore.ts — open/closed state + the source snippet for the
// "Generate variants" modal (TemplateModal.tsx): turns one parameterized
// snippet into several concrete ones, one per value typed in.
import { create } from 'zustand';
import type { Snippet } from '@shared/types';
import { createCloseGuard } from './closeGuard';

interface TemplateState {
  snippet: Snippet | null;
  confirmDiscard: boolean; // asked to close with a list of values typed in — TemplateModal.tsx shows the question
}

const useStore = create<TemplateState>(() => ({ snippet: null, confirmDiscard: false }));

export const templateGuard = createCloseGuard();

export function useTemplateStore(): TemplateState {
  return useStore();
}

export function openTemplateGenerator(snippet: Snippet): void {
  useStore.setState({ snippet, confirmDiscard: false });
}

/** Cancel, Escape, a click outside: closes, unless that would lose something typed — then it asks first. */
export function closeTemplateGenerator(): void {
  if (templateGuard.hasUnsavedEdits()) useStore.setState({ confirmDiscard: true });
  else closeTemplateNow();
}

export function keepEditingTemplate(): void {
  useStore.setState({ confirmDiscard: false });
}

/** Closes without asking — the variants were created, or the user chose to discard. */
export function closeTemplateNow(): void {
  useStore.setState({ snippet: null, confirmDiscard: false });
}

export function isTemplateGeneratorOpen(): boolean {
  return useStore.getState().snippet !== null;
}
