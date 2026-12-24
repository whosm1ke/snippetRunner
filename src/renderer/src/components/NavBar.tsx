// NavBar.tsx — the way to the other screens, by name, at the bottom of the
// window. It stays there while one of them is open (style: .screen ends
// where this begins) and marks the current one. Mounted into index.html's
// #navBar.
import { showSnippet } from '../lib/listView';
import { isProcessRunning } from '../lib/processEngine';
import { closeAllScreens } from '../lib/screens';
import { isAnyScreenOpen } from '../lib/surfaces';
import { openCommandPalette } from '../store/useCommandPaletteStore';
import { openGroups, useGroupsStore } from '../store/useGroupsStore';
import { openPipelines, usePipelinesStore } from '../store/usePipelinesStore';
import { openScheduleOverview, useScheduleOverviewStore } from '../store/useScheduleStore';
import { openHealth, useHealthStore } from '../store/useHealthStore';
import { isHistoryOpen, openHistory, useHistoryStore } from '../store/useHistoryStore';
import { openTerminalHistory, useTerminalHistoryStore } from '../store/useTerminalHistoryStore';
import { openSettings, useSettingsStore } from '../store/useSettingsStore';
import { useSnippetsVersion } from '../store/useSnippetsVersion';
import { state } from '../../modules/state';

/** Background processes, which can be on a tag nobody is looking at. Nothing is here while nothing runs. */
function Running() {
  useSnippetsVersion();
  const running = state.snippets.filter((s) => isProcessRunning(s.id));
  if (running.length === 0) return null;
  const names = running.map((s) => s.name).join(', ');
  return (
    <button
      type="button"
      className="nav-item nav-running"
      data-tip={running.length === 1 ? `${names} is running. Click to show it.` : `Running: ${names}. Click to show the next one.`}
      onClick={() => {
        if (isAnyScreenOpen()) closeAllScreens();
        const at = running.findIndex((s) => s.id === state.filtered[state.selectedIndex]?.id);
        showSnippet(running[(at + 1) % running.length].id);
      }}
    >
      <span className="status-dot" aria-hidden="true" />{running.length} <span className="nav-running-word">running</span>
    </button>
  );
}

export function NavBar() {
  const screens: { id: string; label: string; short?: string; tip: string; current: boolean; open: () => unknown }[] = [
    { id: 'groupsBtn', label: 'Groups', tip: 'Saved sets of snippets you run together', current: useGroupsStore().open, open: openGroups },
    { id: 'pipelinesBtn', label: 'Pipelines', tip: 'Like a group, but each step decides what comes next', current: usePipelinesStore().open, open: openPipelines },
    { id: 'scheduleBtn', label: 'Schedule', tip: 'Everything that runs by itself, soonest first', current: useScheduleOverviewStore().open, open: openScheduleOverview },
    { id: 'healthBtn', label: 'Problems', tip: 'Snippets that failed or point to something that is gone', current: useHealthStore().open, open: openHealth },
    { id: 'historyBtn', label: 'History', tip: 'What ran and what it printed (Ctrl H)', current: useHistoryStore().open, open: openHistory },
    { id: 'terminalHistoryBtn', label: 'From terminal', short: 'Terminal', tip: 'Turn commands from your terminal history into snippets', current: useTerminalHistoryStore().open, open: openTerminalHistory },
    { id: 'settingsBtn', label: 'Settings', tip: '', current: useSettingsStore().open, open: () => openSettings() },
  ];
  // The run history can lie over another screen (a clicked notification), and then it is the one in view.
  if (isHistoryOpen()) for (const s of screens) s.current = s.id === 'historyBtn';
  return (
    <>
      {screens.map(({ id, label, short, tip, current, open }) => (
        <button
          type="button"
          key={id}
          id={id}
          className="nav-item"
          aria-current={current ? 'page' : undefined}
          data-tip={tip || undefined}
          onClick={() => {
            if (current) return;
            if (isAnyScreenOpen()) closeAllScreens();
            void open();
          }}
        >
          {short ? <><span className="wide-text">{label}</span><span className="narrow-text">{short}</span></> : label}
        </button>
      ))}
      <span className="spacer" />
      <Running />
      <button type="button" id="findBtn" className="nav-item nav-find" data-tip="Find any snippet or screen by name" onClick={openCommandPalette}>Find <kbd>Ctrl K</kbd></button>
    </>
  );
}
