// outputView.ts — where a snippet's output is on screen right now.

/** Whether the user is still looking at this run: one that ends after they have scrolled on must not pull the list back. */
export function isOutputInView(snippetId: string): boolean {
  const list = document.getElementById('snippetList')?.getBoundingClientRect();
  const panel = document.querySelector(`.card[data-snippet-id="${CSS.escape(snippetId)}"] .card-output`)?.getBoundingClientRect();
  return Boolean(list && panel && panel.top < list.bottom && panel.bottom > list.top);
}

/** The same, and nothing lies over the list. */
export function isOutputOnScreen(snippetId: string): boolean {
  return isOutputInView(snippetId) && !document.hidden && !document.querySelector('.screen, .modal-overlay');
}
