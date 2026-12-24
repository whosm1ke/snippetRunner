// safe-captures.ts — a snippet's capture patterns, with a time limit. The
// patterns are the user's own, and one like `^(a+)+$` can take longer than
// the age of the universe on a few dozen characters. Run directly, it would
// freeze this process — hotkey, tray and every window request with it.
// `vm` can interrupt a regex in the middle of matching; a plain call can't.
import vm from 'node:vm';
import { extractCaptures, type CapturedValue } from '@shared/captures';
import type { Capture } from '@shared/types';

// For all patterns of one run together, since this is how long everything
// else in the app may stand still. A sane pattern needs milliseconds even
// on the largest output a run can produce.
const TIME_LIMIT_MS = 1000;

const matchScript = new vm.Script('new RegExp(pattern).exec(text)');

/** Same rules as extractCaptures(); a pattern that runs out of time captures nothing. */
export function extractCapturesSafely(captures: Capture[] | null, text: string, limitMs = TIME_LIMIT_MS): CapturedValue[] {
  const deadline = Date.now() + limitMs;
  return extractCaptures(captures, text, (pattern, input) => {
    const left = deadline - Date.now();
    if (left <= 0) return null;
    try {
      return matchScript.runInNewContext({ pattern, text: input }, { timeout: left }) as RegExpExecArray | null;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') console.error(`Capture pattern took too long and was stopped: ${pattern}`);
      throw err;
    }
  });
}
