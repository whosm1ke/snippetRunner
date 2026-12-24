// NavBar.tsx — the way to the other screens, by name, at the bottom of the
// window. It stays there while one of them is open (style: .screen ends
// where this begins) and marks the current one. Mounted into index.html's
// #navBar.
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

export function NavBar() {
  const screens = [
    { id: 'groupsBtn', label: 'Groups', tip: 'Saved sets of snippets you run together', current: useGroupsStore().open, open: openGroups },
    { id: 'pipelinesBtn', label: 'Pipelines', tip: 'Snippets in a chain with branches', current: usePipelinesStore().open, open: openPipelines },
    { id: 'scheduleBtn', label: 'Schedule', tip: 'Everything that runs on a schedule, soonest first', current: useScheduleOverviewStore().open, open: openScheduleOverview },
    { id: 'healthBtn', label: 'Health', tip: 'Broken paths, dangling links, recent failures', current: useHealthStore().open, open: openHealth },
    { id: 'historyBtn', label: 'History', tip: 'What ran and what it printed (Ctrl H)', current: useHistoryStore().open, open: openHistory },
    { id: 'terminalHistoryBtn', label: 'Import', tip: 'Turn commands from your terminal history into snippets', current: useTerminalHistoryStore().open, open: openTerminalHistory },
    { id: 'settingsBtn', label: 'Settings', tip: '', current: useSettingsStore().open, open: () => openSettings() },
  ];
  // The run history can lie over another screen (a clicked notification), and then it is the one in view.
  if (isHistoryOpen()) for (const s of screens) s.current = s.id === 'historyBtn';
  return (
    <>
      {screens.map(({ id, label, tip, current, open }) => (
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
          {label}
        </button>
      ))}
      <span className="spacer" />
      <button type="button" id="findBtn" className="nav-item nav-find" data-tip="Find any snippet or screen by name" onClick={openCommandPalette}>Find <kbd>Ctrl K</kbd></button>
    </>
  );
}
