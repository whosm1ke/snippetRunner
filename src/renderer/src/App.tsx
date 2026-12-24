// App.tsx — the React root. During the strangler-fig migration (see
// CLAUDE.md-to-be / the migration plan) this coexists with the original
// app.js + modules/*.js, taking over one feature at a time; each ported
// piece is added here and its old module deleted/shimmed in the same
// change. Currently owns: the toast host, and the History/Variables/Details
// modals (each renders its own full overlay — index.html no longer has
// static markup for these three, unlike the inline-content pieces mounted
// separately by legacyMounts.tsx).
import { Toaster } from 'sonner';
import { HistoryDrawer } from './components/Modals/HistoryDrawer';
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
import { TemplateModal } from './components/Modals/TemplateModal';
import { CommandPaletteModal } from './components/Modals/CommandPaletteModal';

export function App() {
  return (
    <>
      {/* unstyled + classNames reuses the app's existing .toast/.toast-error/.toast-action-btn look (style.css) — sonner owns stacking/positioning/dismiss, not the visual */}
      {/* Toasts lie over whatever is at the bottom of the window — a dialog's own buttons included — so clicks go through them, except on their own action. `expand` keeps several in a row readable instead of folding them behind the newest. */}
      <Toaster
        position="bottom-center"
        expand
        visibleToasts={4}
        gap={8}
        style={{ pointerEvents: 'none' }}
        toastOptions={{
          unstyled: true,
          style: { pointerEvents: 'none' },
          actionButtonStyle: { pointerEvents: 'auto' },
          classNames: { toast: 'toast', error: 'toast-error', actionButton: 'toast-action-btn' },
        }}
      />
      <HistoryDrawer />
      <VariablesModal />
      <DetailsModal />
      <GroupDetailsModal />
      <EditorModal />
      <GroupsModal />
      <GroupEditorModal />
      <SettingsModal />
      <BatchModal />
      <PipelinesModal />
      <HealthModal />
      <ScheduleModal />
      <TerminalHistoryModal />
      <TemplateModal />
      <CommandPaletteModal /></>
  );
}
