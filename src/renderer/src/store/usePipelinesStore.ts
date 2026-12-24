// usePipelinesStore.ts — the Pipelines screen: whether it is open, on the
// list or on the editor of one pipeline, and the saved pipelines themselves
// (nothing else keeps a copy). The working copy being edited belongs to
// PipelineEditor.tsx.
import { create } from 'zustand';
import type { Pipeline } from '@shared/types';
import { reopenScreen, type ScreenReturnTarget } from '../lib/screenReturn';
import { errorText, ReportedError } from '../lib/errors';
import { showToast } from '../lib/toast';
import { createCloseGuard } from './closeGuard';
import { hideDetailsForNavigation } from './useDetailsStore';

interface PipelinesState {
  open: boolean;
  view: 'list' | 'editor';
  editingId: string | null;
  pipelines: Pipeline[];
  // Set only by openPipelineEditorByIdFrom() — which screen this editor was
  // opened from (Details' "used in pipeline" link, the Schedule screen's own
  // Edit button, …), so closing it jumps straight back there instead of the
  // plain pipelines list (lib/screenReturn.ts).
  returnTo: ScreenReturnTarget | null;
  confirmDiscard: boolean; // asked to leave the editor with unsaved changes — PipelineEditor.tsx shows the question
}

const useStore = create<PipelinesState>(() => ({
  open: false,
  view: 'list',
  editingId: null,
  pipelines: [],
  returnTo: null,
  confirmDiscard: false,
}));

export const pipelineGuard = createCloseGuard();
let afterDiscard: () => void = () => {};

/** Asks first if `leave` would lose what was drawn. */
function leaveEditor(leave: () => void): void {
  if (!pipelineGuard.hasUnsavedEdits()) {
    leave();
    return;
  }
  afterDiscard = leave;
  useStore.setState({ confirmDiscard: true });
}

export function keepEditingPipeline(): void {
  useStore.setState({ confirmDiscard: false });
}

export function discardPipelineChanges(): void {
  useStore.setState({ confirmDiscard: false });
  afterDiscard();
}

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
  return window.electronAPI.getPipelines().catch((err) => reportAndThrow(errorText(err), 'storage-read-pipelines.json'));
}

export async function openPipelines(): Promise<void> {
  const pipelines = await readPipelines();
  useStore.setState({ open: true, view: 'list', editingId: null, pipelines });
}

export function openPipelineEditor(pipeline: Pipeline | null): void {
  useStore.setState({ open: true, view: 'editor', editingId: pipeline ? pipeline.id : null });
}

/** For a link on another screen (Details' "used in pipeline", an Edit button in Schedule): closing the editor leads back to `returnTo`, not to the list. Reads the pipelines first — this screen may not have been open yet. */
export async function openPipelineEditorByIdFrom(pipelineId: string, returnTo: ScreenReturnTarget): Promise<void> {
  // `returnTo` is what brings the user back. Details also remembers that it
  // was left for an editor and reopens when *any* editor closes — here that
  // would be the first "Edit snippet…" opened from this pipeline's own steps.
  hideDetailsForNavigation(null);
  const pipelines = await readPipelines();
  useStore.setState({ open: true, view: 'editor', editingId: pipelineId, pipelines, returnTo });
}

/** Back without asking, for after a save or delete: to the pipelines list, or to the screen openPipelineEditorByIdFrom() was called from. */
export function backFromPipelineEditorNow(): void {
  if (useStore.getState().returnTo) closeNow();
  else useStore.setState({ view: 'list', editingId: null });
}

/** The editor's own Back button. */
export function backFromPipelineEditor(): void {
  leaveEditor(backFromPipelineEditorNow);
}

function closeNow(): void {
  const { returnTo } = useStore.getState();
  useStore.setState({ open: false, returnTo: null });
  reopenScreen(returnTo);
}

export function closePipelines(): void {
  leaveEditor(closeNow);
}

/** The list as last read or saved, for code outside React. */
export function savedPipelines(): Pipeline[] {
  return useStore.getState().pipelines;
}

export function isPipelinesOpen(): boolean {
  return useStore.getState().open;
}

export function isPipelineEditorOpen(): boolean {
  const { open, view } = useStore.getState();
  return open && view === 'editor';
}

/** Takes over a list the main process changed on its own (a scheduled run). An open editor isn't disturbed: its working copy is its own state. */
export function setPipelines(pipelines: Pipeline[]): void {
  useStore.setState({ pipelines });
}

export async function savePipelinesList(pipelines: Pipeline[]): Promise<void> {
  const saved = await window.electronAPI.savePipelines(pipelines).catch((err) => reportAndThrow(`Your pipelines were not saved. ${errorText(err)}`, 'storage-write-pipelines.json'));
  useStore.setState({ pipelines: saved });
}
