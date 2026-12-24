// app.ts — renderer entry point (loaded as a native ES module from
// index.html). Wires the header's search/sort/group controls, does the
// initial data load, and imports every other not-yet-React-mounted module
// so their self-registering event listeners attach.
import { dom } from './modules/dom';
import { state } from './modules/state';
import { applyAppearance } from './src/lib/appearance';
import { startMainSync } from './src/lib/mainSync';
import { ReportedError } from './src/lib/errors';
import { isAnySurfaceOpen } from './src/lib/surfaces';
import { refresh } from './src/components/Card/SnippetList';
import { openHistory } from './src/store/useHistoryStore';
import { openModal } from './src/store/useEditorStore';
import { openGroups } from './src/store/useGroupsStore';
import { openSettings } from './src/store/useSettingsStore';
import { openPipelines } from './src/store/usePipelinesStore';
import { openHealth } from './src/store/useHealthStore';
import { openScheduleOverview } from './src/store/useScheduleStore';
import { openTerminalHistory } from './src/store/useTerminalHistoryStore';
import { showToast } from './src/lib/toast';
import { bootstrapRunningProcesses } from './src/lib/processEngine';

// Safety net: an uncaught error or a rejected promise nobody .catch()'d
// would otherwise fail completely silently in here — no crash dialog, no
// visible symptom beyond "that button just didn't do anything," which is
// exactly the kind of bug that's painful to track down after the fact.
// Surface it as a toast (there's no third-party script in this app that
// could trip these benignly, so a hit here is always worth seeing) and log
// the real error/stack for whoever goes digging.
window.addEventListener('error', (e) => {
  // The one benign hit: Chromium reports this when a resize observer (every
  // dropdown has one, for its position) needs another frame to settle.
  // Nothing went wrong, but each dropdown greeted the user with a stack of
  // "Something went wrong" toasts.
  if (/^ResizeObserver loop/.test(e.message)) {
    e.preventDefault();
    return;
  }
  console.error('Unhandled renderer error:', e.error || e.message);
  showToast('Something went wrong — see the console for details.', 'error');
});
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason instanceof ReportedError) { // the user already knows, in better words
    e.preventDefault();
    return;
  }
  console.error('Unhandled promise rejection:', e.reason);
  showToast('Something went wrong — see the console for details.', 'error');
});

// Side-effect imports: each of these attaches its own event listeners at
// module-load time (buttons, self-registered event-bus handlers).
import './modules/batch';
import './src/lib/keyboard';

dom.searchInput.addEventListener('input', refresh);
dom.historyBtn.addEventListener('click', openHistory);
dom.addBtn.addEventListener('click', () => openModal(null));
dom.groupsBtn.addEventListener('click', openGroups);
// Not `openSettings` directly — addEventListener hands its handler the
// click MouseEvent as the first argument, which openSettings() would
// otherwise treat as its (optional) SettingsCategory parameter.
dom.settingsBtn.addEventListener('click', () => openSettings());
dom.pipelinesBtn.addEventListener('click', openPipelines);
dom.healthBtn.addEventListener('click', openHealth);
dom.scheduleBtn.addEventListener('click', openScheduleOverview);
dom.terminalHistoryBtn.addEventListener('click', openTerminalHistory);

dom.groupViewBtn.addEventListener('click', () => {
  state.groupView = !state.groupView;
  localStorage.setItem('snippetRunner.groupView', state.groupView ? '1' : '0');
  dom.groupViewBtn.classList.toggle('active', state.groupView);
  refresh();
});

window.electronAPI.onWindowShown(() => {
  // The window hides as soon as another one is clicked, so coming back from
  // copying something is the usual way to get here in the middle of filling
  // a form in. Its field still has the focus: leave it, and the list, alone.
  const typingElsewhere = document.activeElement !== dom.searchInput && document.activeElement?.matches('input:not([type="checkbox"]), textarea');
  if (isAnySurfaceOpen() || typingElsewhere) return;
  dom.searchInput.value = '';
  dom.searchInput.focus();
  refresh();
});

// A scheduled run's notification was clicked — surface what happened.
window.electronAPI.onOpenHistoryRequest(() => openHistory());

// --- Initial bootstrap ---
dom.groupViewBtn.classList.toggle('active', state.groupView);
applyAppearance();

void startMainSync().then(() => dom.searchInput.focus());
void bootstrapRunningProcesses(); // picks up anything still running from before a renderer reload/crash — see its own doc comment
