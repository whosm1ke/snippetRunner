// errors.ts — turning a failure into words for the user, and marking the
// ones they have already been told about.

/** Thrown after the user has already seen a message about the failure, so the catch-all in app.ts doesn't add a second, vaguer one. */
export class ReportedError extends Error {}

/** The useful part of an error's message. A failed IPC call arrives wrapped as "Error invoking remote method 'x': Error: <message>". */
export function errorText(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^(?:\w*Error:\s*)+/, '') || 'Unknown error';
}
