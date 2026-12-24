// UpdatesPage.tsx — Settings → Updates: checking, downloading and installing are three separate clicks.
import { useEffect, useState } from 'react';
import { useSettingsStore } from '../../../store/useSettingsStore';

export function UpdatesPage() {
  const { updateStatus } = useSettingsStore();
  const [version, setVersion] = useState('—');

  useEffect(() => {
    window.electronAPI.getAppVersion().then(setVersion);
  }, []);

  const { status: kind, message, version: updateVersion, percent } = updateStatus;
  const statusText =
    {
      idle: '',
      checking: 'Checking…',
      'not-available': "You're up to date.",
      available: `Update available — v${updateVersion}`,
      downloading: `Downloading… ${percent}%`,
      downloaded: `Update ready — v${updateVersion}. Restart to install.`,
      error: `Update check failed: ${message}`,
      unsupported: message,
    }[kind] || '';

  return (
    <div className="settings-section">
      <div className="settings-section-title">Updates</div>
      <p className="field-hint">
        Version <span>{version}</span>
      </p>
      <div className="update-row">
        <button
          type="button"
          id="checkUpdateBtn"
          className="btn btn-small"
          disabled={kind === 'checking' || kind === 'downloading' || kind === 'unsupported'}
          onClick={() => window.electronAPI.checkForUpdates()}
        >
          Check for updates
        </button>
        <span className="field-hint">{statusText}</span>
      </div>
      {kind === 'downloading' && (
        <div className="update-progress-row">
          <div className="update-progress-bar">
            <div className="update-progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}
      <div className="modal-actions modal-actions-left">
        {kind === 'available' && (
          <button type="button" id="downloadUpdateBtn" className="btn btn-primary btn-small" onClick={() => window.electronAPI.downloadUpdate()}>
            Download update
          </button>
        )}
        {kind === 'downloaded' && (
          <button type="button" id="restartUpdateBtn" className="btn btn-primary btn-small" onClick={() => window.electronAPI.quitAndInstall()}>
            Restart &amp; install
          </button>
        )}
      </div>
    </div>
  );
}
