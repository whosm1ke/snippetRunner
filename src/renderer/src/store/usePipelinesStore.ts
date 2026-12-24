// usePipelinesStore.ts — open/closed + list/editor view state for the
// Pipelines screen, plus the saved pipelines list itself (nothing else in
// the app reads it, unlike groups/variables — safe to keep fully local
// here rather than split against modules/state.js). Ported from
// modules/pipeline-editor.js. The *working copy* being edited
// (nodes/edges/selection) is PipelinesModal.tsx's own local component
// state, not here — see that file's header comment on why (Phase 10: the
// migration plan's canvas-drag escape hatch needs it local, not global).
import { create } from 'zustand';
import type { Pipeline } from '@shared/types';
import { reopenScreen, type ScreenReturnTarget } from '../lib/screenReturn';
import { errorText, ReportedError } from '../lib/errors';
import { showToast } from '../lib/toast';
import { hideDetailsForNavigation } from './useDetailsStore';

interface PipelinesState {
  open: boolean;
  view: 'list' | 'editor';
  editingId: string | null;
  pipelines: Pipeline[];
  // Set only by closePipelinesForRun() (never the header Back button's plain
  // closePipelines()) — lets the onBatchModalClosed subscription in
  // PipelinesModal.tsx tell "this screen closed to hand off to a run's
  // results modal, reopen once that's dismissed" apart from "the user backed
  // out on purpose, leave it closed."
  pendingReopen: boolean;
  // Set only by openPipelineEditorByIdFrom() — which screen this editor was
  // opened from (Details' "used in pipeline" link, the Schedule screen's own
  // Edit button, …), so closing it jumps straight back there instead of the
  // plain pipelines list. Mirrors useGroupsStore.ts's identical field — see
  // lib/screenReturn.ts's own header comment.
  returnTo: ScreenReturnTarget | null;
}

const useStore = create<PipelinesState>(() => ({
  open: false,
  view: 'list',
  editingId: null,
  pipelines: [],
  pendingReopen: false,
  returnTo: null,
}));

export function usePipelinesStore(): PipelinesState {
  return useStore();
}

// The toast ids are the ones lib/mainSync.ts gives main's own report of the same failure.
function reportAndThrow(message: string, id: string): never {
  showToast(message, 'error', undefined, undefined, { id });
  throw new ReportedError(message);
}

/** Rejects instead of answering with an empty list when the file can't be read — an empty list on screen could be saved over the real one. */
async function readPipelines(): Promise<Pipeline[]> {
  return window.electronAPI.getPipelines().catch((err) => reportAndThrow(`Could not read your pipelines: ${errorText(err)}`, 'storage-read-pipelines.json'));
}

export async function openPipelines(): Promise<void> {
  const pipelines = await readPipelines();
  useStore.setState({ open: true, view: 'list', editingId: null, pipelines });
}

export function openPipelineEditor(pipeline: Pipeline | null): void {
  useStore.setState({ open: true, view: 'editor', editingId: pipeline ? pipeline.id : null });
}

/**
 * Opens straight to the editor for a pipeline id without requiring the
 * caller to already hold a fresh `pipelines` list — unlike
 * `openPipelineEditor` above (which trusts the store's current list, fine
 * when called from within the Pipelines screen itself), this re-fetches
 * first. Needed by DetailsModal.tsx's "used in pipeline" links: the
 * Pipelines screen may never have been opened yet this session, so the
 * store's `pipelines` could still be the empty initial array.
 */
export async function openPipelineEditorById(pipelineId: string): Promise<void> {
  const pipelines = await readPipelines();
  useStore.setState({ open: true, view: 'editor', editingId: pipelineId, pipelines, returnTo: null });
}

/** Same as openPipelineEditorById, but for a link that should come from — and return to — some other screen (Details' "used in pipeline" link, the Schedule screen's own Edit button, …): closing this editor jumps straight back to `returnTo` instead of landing on the plain pipelines list. */
export async function openPipelineEditorByIdFrom(pipelineId: string, returnTo: ScreenReturnTarget): Promise<void> {
  // `returnTo` is what brings the user back. Details also remembers that it
  // was left for an editor and reopens when *any* editor closes — here that
  // would be the first "Edit snippet…" opened from this pipeline's own steps.
  hideDetailsForNavigation(null);
  const pipelines = await readPipelines();
  useStore.setState({ open: true, view: 'editor', editingId: pipelineId, pipelines, returnTo });
}

export function showPipelinesListView(): void {
  useStore.setState({ view: 'list', editingId: null });
}

/** The editor's own Back button: the plain pipelines list, unless this editor was opened via openPipelineEditorByIdFrom(), in which case it closes straight through to that screen instead. */
export function backFromPipelineEditor(): void {
  if (useStore.getState().returnTo) closePipelines();
  else showPipelinesListView();
}

export function closePipelines(): void {
  const { returnTo } = useStore.getState();
  useStore.setState({ open: false, returnTo: null });
  reopenScreen(returnTo);
}

/** Same as closePipelines(), but for the "hand off to a run's results modal" case — see pendingReopen's comment above. `view`/`editingId` are left untouched (already the case for a plain closePipelines()), so reopening lands back exactly where the run started from. */
export function closePipelinesForRun(): void {
  useStore.setState({ open: false, pendingReopen: true });
}

/** Wired to lib/events.ts's onBatchModalClosed by PipelinesModal.tsx — reopens iff the modal that just closed is the one closePipelinesForRun() itself handed off to; a no-op for every other batch/group/tag run's own results modal closing. */
export function consumePendingReopen(): void {
  if (useStore.getState().pendingReopen) useStore.setState({ open: true, pendingReopen: false });
}

export function isPipelinesOpen(): boolean {
  return useStore.getState().open;
}

/** Takes over a list the main process changed on its own (a scheduled run). An open editor isn't disturbed: its working copy is its own state. */
export function setPipelines(pipelines: Pipeline[]): void {
  useStore.setState({ pipelines });
}

export async function savePipelinesList(pipelines: Pipeline[]): Promise<void> {
  const saved = await window.electronAPI.savePipelines(pipelines).catch((err) => reportAndThrow(`Your pipelines were not saved: ${errorText(err)}`, 'storage-write-pipelines.json'));
  useStore.setState({ pipelines: saved });
}
