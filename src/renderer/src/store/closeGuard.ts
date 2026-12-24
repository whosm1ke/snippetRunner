// closeGuard.ts — "is there anything typed in this form that closing it would
// lose?" The answer lives in the form component, while closing is asked for
// from outside React as well (Escape in lib/keyboard.ts), so the open form
// registers a check here and its store asks before closing.
export interface CloseGuard {
  /** Called by the open form; returns the function that unregisters it again. */
  watch(hasUnsavedEdits: () => boolean): () => void;
  hasUnsavedEdits(): boolean;
}

export function createCloseGuard(): CloseGuard {
  let check: (() => boolean) | null = null;
  return {
    watch(hasUnsavedEdits) {
      check = hasUnsavedEdits;
      return () => {
        if (check === hasUnsavedEdits) check = null;
      };
    },
    hasUnsavedEdits: () => (check ? check() : false),
  };
}
