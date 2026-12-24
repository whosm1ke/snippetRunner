// surfaces.ts — everything that can be open on top of the snippet list, as
// one ordered stack: what Escape closes next, and whether the list's own
// shortcuts apply at all.
//
// The order is the one things are painted in, topmost first. Dialogs
// (`.modal-overlay`) are above the history drawer, which is above every
// full-window `.screen`; among dialogs, which all share one z-index, the one
// later in App.tsx's JSX is on top — keep the two lists in step. Menus,
// dropdowns and pickers are above all of it and close themselves:
// keyboard.ts leaves their Escape alone.
import { closeModal, isEditorOpen } from '../store/useEditorStore';
import { closeDetails, isDetailsOpen } from '../store/useDetailsStore';
import { closeHistory, isHistoryOpen } from '../store/useHistoryStore';
import { closeSettings, isSettingsOpen } from '../store/useSettingsStore';
import { closeVariables, isVariablesOpen } from '../store/useVariablesStore';
import { closeGroups, isGroupsOpen, closeGroupEditor, isGroupEditorOpen } from '../store/useGroupsStore';
import { closePipelines, isPipelinesOpen } from '../store/usePipelinesStore';
import { closeHealth, isHealthOpen } from '../store/useHealthStore';
import { closeScheduleOverview, isScheduleOverviewOpen } from '../store/useScheduleStore';
import { closeTerminalHistory, isTerminalHistoryOpen } from '../store/useTerminalHistoryStore';
import { closeTemplateGenerator, isTemplateGeneratorOpen } from '../store/useTemplateStore';
import { closeCommandPalette, isCommandPaletteOpen } from '../store/useCommandPaletteStore';
import { closeBatchModal, isBatchModalOpen, isBatchRunning } from '../store/useBatchStore';

interface Surface {
  isOpen(): boolean;
  close(): void;
}

const DIALOGS: Surface[] = [
  { isOpen: isCommandPaletteOpen, close: closeCommandPalette },
  { isOpen: isTemplateGeneratorOpen, close: closeTemplateGenerator },
  // The results window is the only place a running batch can be watched and
  // an approval gate answered, and nothing can open it again — so, like its
  // own Close button, Escape waits until the run is over.
  { isOpen: isBatchModalOpen, close: () => { if (!isBatchRunning()) closeBatchModal(); } },
  { isOpen: isGroupEditorOpen, close: closeGroupEditor },
  { isOpen: isEditorOpen, close: closeModal },
  { isOpen: isDetailsOpen, close: closeDetails },
  { isOpen: isVariablesOpen, close: closeVariables },
];

const DRAWER: Surface = { isOpen: isHistoryOpen, close: closeHistory };

// Only one is open at a time, except on the way from one to another.
const SCREENS: Surface[] = [
  { isOpen: isPipelinesOpen, close: closePipelines },
  { isOpen: isGroupsOpen, close: closeGroups },
  { isOpen: isHealthOpen, close: closeHealth },
  { isOpen: isScheduleOverviewOpen, close: closeScheduleOverview },
  { isOpen: isTerminalHistoryOpen, close: closeTerminalHistory },
  { isOpen: isSettingsOpen, close: closeSettings },
];

const SURFACES = [...DIALOGS, DRAWER, ...SCREENS];

// Dialogs that belong to one component's own state rather than a store (a
// run's "fill in the values" step) add themselves while they are open. They
// always appear over whatever opened them, so the latest one is on top.
const layers: { close(): void }[] = [];

/** Puts a dialog on top of the stack; returns the function that takes it off. Components use hooks/useEscapeLayer.ts. */
export function pushLayer(close: () => void): () => void {
  const layer = { close };
  layers.push(layer);
  return () => {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
  };
}

export function isAnySurfaceOpen(): boolean {
  return layers.length > 0 || SURFACES.some((s) => s.isOpen());
}

/** Whether the list is covered by a screen — the nav bar is still in reach then, unlike under a dialog. */
export function isAnyScreenOpen(): boolean {
  return DRAWER.isOpen() || SCREENS.some((s) => s.isOpen());
}

/** Whether something lies over the current screen — keys meant for that screen (Delete on the pipeline canvas) are not for it then. */
export function isScreenCovered(): boolean {
  return layers.length > 0 || DIALOGS.some((s) => s.isOpen()) || DRAWER.isOpen();
}

/** Closes the topmost surface. Returns false if nothing was open; a surface that may not be closed right now still counts as open. */
export function closeTopSurface(): boolean {
  const top = layers[layers.length - 1] ?? SURFACES.find((s) => s.isOpen());
  top?.close();
  return Boolean(top);
}
