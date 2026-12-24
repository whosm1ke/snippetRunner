// useSaveOnce.ts — the Save button of every form. A second click while the
// first save is still being written must not save twice (it used to create
// the same snippet or group two times), and a save that fails has to say so
// while the form is still there to try again.
import { useRef } from 'react';
import { ReportedError } from '../../lib/errors';
import { showToast } from '../../lib/toast';

export function useSaveOnce(): (save: () => Promise<void>) => Promise<void> {
  const saving = useRef(false);
  return async (save) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await save();
    } catch (err) {
      if (err instanceof ReportedError) return; // the user has been told already
      console.error('Save failed:', err);
      showToast('Not saved: the data file is read-only or in use. Your text is still here — try again.', 'error');
    } finally {
      saving.current = false;
    }
  };
}
