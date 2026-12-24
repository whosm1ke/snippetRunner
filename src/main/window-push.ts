// window-push.ts — the one way non-UI main code sends an event to the
// launcher window. Storage modules need to announce changes, and window.ts
// itself reads settings through storage: importing window.ts from there
// would be a cycle. So this leaf holds a sender that window.ts registers.
type Sender = (channel: string, payload: unknown) => void;

let sender: Sender | null = null;

/** Called once by window.ts (and by tests that want to see what was sent). */
export function setWindowSender(next: Sender | null): void {
  sender = next;
}

/** Sends to the launcher window if there is one. Never throws: a missing or closing window must not fail the storage write that triggered this. */
export function pushToWindow(channel: string, payload: unknown): void {
  try {
    sender?.(channel, payload);
  } catch (err) {
    console.error(`Could not send ${channel} to the window:`, err);
  }
}
