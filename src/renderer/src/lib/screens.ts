// screens.ts — closes every full-window `.screen` at once, for whatever is
// about to open another one. Screens share one z-index, so the one later in
// App.tsx is on top, not the one opened last: a screen opened while another
// is open could end up behind it. The run history is the one that may lie
// over another screen (see surfaces.ts), and it is last in App.tsx for that
// reason. Dialogs are above all screens and don't need this.
import { closeHealth } from '../store/useHealthStore';
import { closeHistory } from '../store/useHistoryStore';
import { closeScheduleOverview } from '../store/useScheduleStore';
import { closeSettings } from '../store/useSettingsStore';
import { closeTerminalHistory } from '../store/useTerminalHistoryStore';
import { closeGroups } from '../store/useGroupsStore';
import { closePipelines } from '../store/usePipelinesStore';
import { markScreenToScreenNav } from './screenAnimation';

export function closeAllScreens(): void {
  // What opens next takes the place of a screen, so it must not fade in (see screenAnimation.ts).
  markScreenToScreenNav();
  closeHealth();
  closeHistory();
  closeScheduleOverview();
  closeSettings();
  closeTerminalHistory();
  closeGroups();
  closePipelines();
}
