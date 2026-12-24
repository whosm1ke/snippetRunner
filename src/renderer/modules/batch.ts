// batch.ts — select mode (multi-select across categories/filters) and the
// batch bar. The modal itself (order/mode config + live results) is
// src/renderer/src/components/Modals/BatchModal.tsx / store/useBatchStore.ts.
// This file wires the header's select-mode button and the batch bar the
// same direct-DOM-event way app.ts wires History/Add/Groups/Settings/
// Pipelines — not componentized, since it's the same category of static
// header control as those.
import { dom } from './dom';
import { state } from './state';
import { refresh } from '../src/lib/listView';
import { onSnippetsChanged } from '../src/lib/events';
import { openBatchConfig } from '../src/store/useBatchStore';

function updateBatchBar(): void {
  const count = state.selectedIds.size;
  dom.batchBar.hidden = !state.selectMode;
  dom.home.toggleAttribute('data-selecting', state.selectMode);
  dom.batchCount.textContent = count === 0 ? 'Choose snippets to run together' : `${count} selected`;
  dom.batchClearBtn.disabled = dom.batchRunBtn.disabled = count === 0;
}
document.addEventListener('batch-selection-changed', updateBatchBar);

// A selected snippet that has been deleted can't be run, so it mustn't be counted either.
onSnippetsChanged(() => {
  if (state.selectedIds.size === 0) return;
  const existing = new Set(state.snippets.map((s) => s.id));
  state.selectedIds.forEach((id) => { if (!existing.has(id)) state.selectedIds.delete(id); });
  updateBatchBar();
});

export function setSelectMode(on: boolean): void {
  state.selectMode = on;
  dom.selectModeBtn.ariaPressed = String(on);
  if (!on) state.selectedIds.clear();
  updateBatchBar();
  refresh();
}
dom.selectModeBtn.addEventListener('click', () => setSelectMode(!state.selectMode));

dom.batchClearBtn.addEventListener('click', () => {
  state.selectedIds.clear();
  updateBatchBar();
  refresh();
});

dom.batchRunBtn.addEventListener('click', () => {
  const selected = state.snippets.filter((s) => state.selectedIds.has(s.id));
  if (selected.length === 0) return;
  openBatchConfig(selected);
});
