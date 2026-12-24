// SettingsModal.tsx — the Settings screen: the list of pages on the left, the
// chosen one on the right. The pages are in settings/, one file each.
import { useEffect, useState } from 'react';
import { ArrowLeft, BookMarked, Database, HelpCircle, Palette, RefreshCw, SlidersHorizontal, Webhook } from 'lucide-react';
import { useSettingsStore, closeSettings, type SettingsCategory } from '../../store/useSettingsStore';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { AppearancePage } from './settings/AppearancePage';
import { BehaviorPage } from './settings/BehaviorPage';
import { DataPage } from './settings/DataPage';
import { FileTriggers } from './settings/FileTriggers';
import { HelpPage } from './settings/HelpPage';
import { HttpTrigger } from './settings/HttpTrigger';
import { LibrariesPage } from './settings/LibrariesPage';
import { UpdatesPage } from './settings/UpdatesPage';

const SETTINGS_CATEGORIES: { id: SettingsCategory; label: string; icon: typeof Palette }[] = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'behavior', label: 'Behavior', icon: SlidersHorizontal },
  { id: 'automation', label: 'Automation', icon: Webhook },
  { id: 'updates', label: 'Updates', icon: RefreshCw },
  { id: 'libraries', label: 'Libraries', icon: BookMarked },
  { id: 'data', label: 'Data', icon: Database },
  { id: 'help', label: 'Help', icon: HelpCircle },
];

export function SettingsModal() {
  const { open, initialCategory } = useSettingsStore();
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  useEffect(() => {
    if (open) setCategory(initialCategory);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  return (
    <div className={'screen' + (skipAnim ? ' screen-no-anim' : '')}>
      <div className="screen-header">
        <button type="button" className="icon-btn" title="Back" onClick={closeSettings}>
          <ArrowLeft size={16} />
        </button>
        <div className="screen-header-title">
          <h2>Settings</h2>
        </div>
      </div>
      <div className="settings-screen-layout">
        <nav className="settings-nav">
          {SETTINGS_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              className={'settings-nav-item' + (category === c.id ? ' active' : '')}
              aria-current={category === c.id ? 'page' : undefined}
              onClick={() => setCategory(c.id)}
            >
              <c.icon size={15} />
              <span>{c.label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-panel no-scrollbar">
          {category === 'appearance' && <AppearancePage />}
          {category === 'behavior' && <BehaviorPage />}
          {category === 'automation' && (
            <>
              <HttpTrigger />
              <FileTriggers />
            </>
          )}
          {category === 'updates' && <UpdatesPage />}
          {category === 'libraries' && <LibrariesPage />}
          {category === 'data' && (
            <>
              <DataPage />
              <p className="field-hint" style={{ margin: '4px 0 12px' }}>
                Toggle the launcher anytime from the tray icon, or with the global hotkey (Behavior).
              </p>
            </>
          )}
          {category === 'help' && <HelpPage />}
        </div>
      </div>
    </div>
  );
}
