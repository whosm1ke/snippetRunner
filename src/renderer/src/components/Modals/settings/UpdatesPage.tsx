// UpdatesPage.tsx — Settings → Updates: checking, downloading and installing
// are three separate clicks, nothing goes further by itself.
import { useEffect, useState } from 'react';
import { ArrowDown, RotateCcw } from 'lucide-react';
import type { UpdateStatusEvent } from '@shared/types';
import { useSettingsStore } from '../../../store/useSettingsStore';

function statusText({ status, version, message }: UpdateStatusEvent): string {
  switch (status) {
    case 'checking': return 'Checking…';
    case 'not-available': return 'This is the newest version.';
    case 'available': return `Version ${version} is available.`;
    case 'downloading': return 'Downloading the new version.';
    case 'downloaded': return `Version ${version} is ready to install.`;
    case 'error': return `The check or the download failed: ${message}`;
    case 'unsupported': return message ?? '';
    default: return '';
  }
}

export function UpdatesPage() {
  const { updateStatus } = useSettingsStore();
  const [version, setVersion] = useState('');
  useEffect(() => { void window.electronAPI.getAppVersion().then(setVersion); }, []);

  const { status, percent = 0 } = updateStatus;
  const hasUpdate = status === 'available' || status === 'downloaded';
  const progress = status === 'downloaded' ? 100 : percent;

  return (
    <>
      <div role="status">
        <h3 className="settings-title">Version {version}</h3>
        <p className={status === 'error' ? 'update-status failed' : 'update-status'}>{statusText(updateStatus)}</p>
      </div>
      {(status === 'downloading' || status === 'downloaded') && (
        <div>
          <div className="update-progress" role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <div style={{ width: `${progress}%` }} />
          </div>
          <p className="field-hint">{status === 'downloaded' ? 'Downloaded' : `${progress}%`}</p>
        </div>
      )}
      <div className="settings-buttons">
        {status === 'available' && <button type="button" id="downloadUpdateBtn" className="btn btn-primary" onClick={() => void window.electronAPI.downloadUpdate()}><ArrowDown /><span>Download</span></button>}
        {status === 'downloaded' && <button type="button" id="restartUpdateBtn" className="btn btn-primary" onClick={() => void window.electronAPI.quitAndInstall()}><RotateCcw /><span>Restart and install</span></button>}
        <button
          type="button"
          id="checkUpdateBtn"
          className={hasUpdate || status === 'downloading' ? 'btn' : 'btn btn-primary'}
          disabled={status === 'checking' || status === 'downloading' || status === 'unsupported'}
          onClick={() => void window.electronAPI.checkForUpdates()}
        >
          {status === 'idle' || status === 'unsupported' ? 'Check for updates' : 'Check again'}
        </button>
      </div>
      <p className="field-hint">Nothing is downloaded or installed until you press a button.</p>
    </>
  );
}
