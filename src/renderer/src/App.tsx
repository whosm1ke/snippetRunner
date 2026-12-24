// App.tsx — the React root. During the strangler-fig migration (see
// CLAUDE.md-to-be / the migration plan) this coexists with the original
// app.js + modules/*.js, taking over one feature at a time; each ported
// piece is added here and its old module deleted/shimmed in the same
// change. Currently owns: the toast host and every screen and dialog (each
// renders its own full overlay, unlike the inline-content pieces mounted
// separately by legacyMounts.tsx).
//
// Dialogs share one z-index, so a later one here is painted over an earlier
// one — lib/surfaces.ts lists them in the same order for Escape.
import { Toaster } from 'sonner';
import { CircleCheck, Info, OctagonX, X } from 'lucide-react';
import { VariablesModal } from './components/Modals/VariablesModal';
import { DetailsModal } from './components/Modals/DetailsModal';
import { GroupDetailsModal } from './components/Modals/GroupDetailsModal';
import { EditorModal } from './components/Modals/EditorModal';
import { GroupsModal } from './components/Modals/GroupsModal';
import { GroupEditorModal } from './components/Modals/GroupEditorModal';
import { SettingsModal } from './components/Modals/SettingsModal';
import { BatchModal } from './components/Modals/BatchModal';
import { PipelinesModal } from './components/Modals/PipelinesModal';
import { HealthModal } from './components/Modals/HealthModal';
import { ScheduleModal } from './components/Modals/ScheduleModal';
import { TerminalHistoryModal } from './components/Modals/TerminalHistoryModal';
import { HistoryScreen } from './components/Modals/HistoryScreen';
import { TemplateModal } from './components/Modals/TemplateModal';
import { CommandPaletteModal } from './components/Modals/CommandPaletteModal';
import { useGroupDetailsStore, closeGroupDetails } from './store/useGroupDetailsStore';
import { useEscapeLayer } from './hooks/useEscapeLayer';
import { useFocusReturn } from './hooks/useFocusReturn';

/** Behaviour that belongs to the overlays as a whole rather than to any one of them. */
function OverlayKeys() {
  const { group } = useGroupDetailsStore();
  useEscapeLayer(group !== null, closeGroupDetails); // always opened from another surface, always on top of it
  useFocusReturn();
  return null;
}

export function App() {
  return (
    <>
      {/* sonner owns stacking, position and dismissal; the look is controls.css's .toast */}
      {/* Toasts lie over whatever is at the bottom of the window — a dialog's own buttons included — so clicks go through them, except on their own action. `expand` keeps several in a row readable instead of folding them behind the newest. */}
      <Toaster
        position="bottom-right"
        offset={{ bottom: 48, right: 14 }}
        mobileOffset={{ bottom: 48, right: 14, left: 14 }}
        closeButton
        icons={{ info: <Info />, success: <CircleCheck />, error: <OctagonX />, close: <X /> }}
        expand
        visibleToasts={4}
        gap={8}
        style={{ pointerEvents: 'none' }}
        toastOptions={{
          unstyled: true,
          closeButtonAriaLabel: 'Dismiss',
          style: { pointerEvents: 'none' },
          actionButtonStyle: { pointerEvents: 'auto' },
          classNames: { toast: 'toast', error: 'toast-error', success: 'toast-success', actionButton: 'toast-action-btn' },
        }}
      />
      <DetailsModal />
      <GroupDetailsModal />
      <EditorModal />
      <VariablesModal /> {/* the editor opens it, over itself */}
      <GroupsModal />
      <GroupEditorModal />
      <SettingsModal />
      <BatchModal />
      <PipelinesModal />
      <HealthModal />
      <ScheduleModal />
      <TerminalHistoryModal />
      <HistoryScreen /> {/* after the other screens: it can open over one of them */}
      <TemplateModal />
      <CommandPaletteModal />
      <OverlayKeys />
    </>
  );
}
