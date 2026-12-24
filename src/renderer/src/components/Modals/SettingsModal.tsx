// SettingsModal.tsx — the Settings screen: the list of pages on the left, the
// chosen one on the right. The pages are in settings/, one file each.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookMarked, Droplet, Info, Keyboard, RefreshCw, SquareTerminal, Webhook } from 'lucide-react';
import { useSettingsStore, closeSettings, type SettingsCategory } from '../../store/useSettingsStore';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { Screen } from './Screen';
import { AppearancePage } from './settings/AppearancePage';
import { AutomationPage } from './settings/AutomationPage';
import { BehaviorPage } from './settings/BehaviorPage';
import { DataPage } from './settings/DataPage';
import { HelpPage } from './settings/HelpPage';
import { LibrariesPage } from './settings/LibrariesPage';
import { UpdatesPage } from './settings/UpdatesPage';

const PAGES: { id: SettingsCategory; label: string; icon: ReactNode; page: ReactNode }[] = [
  { id: 'appearance', label: 'Appearance', icon: <Droplet />, page: <AppearancePage /> },
  { id: 'behavior', label: 'Behavior', icon: <Keyboard />, page: <BehaviorPage /> },
  { id: 'automation', label: 'Automation', icon: <Webhook />, page: <AutomationPage /> },
  { id: 'updates', label: 'Updates', icon: <RefreshCw />, page: <UpdatesPage /> },
  { id: 'libraries', label: 'Shared snippets', icon: <BookMarked />, page: <LibrariesPage /> },
  { id: 'data', label: 'Data', icon: <SquareTerminal />, page: <DataPage /> },
  { id: 'help', label: 'Help', icon: <Info />, page: <HelpPage /> },
];

export function SettingsModal() {
  const { open, initialCategory } = useSettingsStore();
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setCategory(initialCategory);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => { panelRef.current?.scrollTo(0, 0); }, [category]);
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  return (
    <Screen title="Settings" skipAnim={skipAnim} onBack={closeSettings}>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings pages">
          {PAGES.map(({ id, label, icon }) => (
            <button type="button" key={id} className="settings-nav-item" aria-current={category === id ? 'page' : undefined} onClick={() => setCategory(id)}>
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-panel" ref={panelRef}>{PAGES.find((p) => p.id === category)?.page}</div>
      </div>
    </Screen>
  );
}
