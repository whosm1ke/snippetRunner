// HttpTrigger.tsx — Settings → Automation: the local HTTP server through
// which other programs start snippets (main/triggerServer.ts). What a
// request can carry is explained in Help, "HTTP triggers".
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { TriggerConfig } from '@shared/types';
import { FieldError } from '../../shared/FieldError';
import { IconButton } from '../../shared/IconButton';
import { errorText } from '../../../lib/errors';
import { showToast } from '../../../lib/toast';
import { CopyButton } from '../../shared/CopyButton';
import { SnippetPickerField } from '../../shared/SnippetPicker';
import { useSnippetsVersion } from '../../../store/useSnippetsVersion';
import { state } from '../../../../modules/state';
import { Toggle } from './Setting';

type Config = TriggerConfig & { running: boolean };

export function HttpTrigger() {
  const [config, setConfig] = useState<Config | null>(null);
  const [cantRead, setCantRead] = useState<string | null>(null);
  const [portInput, setPortInput] = useState('');
  const [portProblem, setPortProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState('');
  useSnippetsVersion();

  useEffect(() => {
    window.electronAPI.getTriggerConfig().then(
      (c) => { setConfig(c); setPortInput(String(c.port)); },
      (err) => setCantRead(errorText(err)),
    );
  }, []);

  if (!config) return <FieldError id="triggerConfig" message={cantRead} />;

  async function apply(patch: { enabled?: boolean; port?: number }): Promise<Config> {
    setBusy(true);
    try {
      let next = await window.electronAPI.setTriggerConfig(patch);
      if (next.enabled) {
        // Whether the port was free is known only once the server has tried to
        // open it — the first answer said "running" for a port in use.
        await new Promise((resolve) => setTimeout(resolve, 400));
        next = await window.electronAPI.getTriggerConfig();
      }
      setConfig(next);
      return next;
    } finally {
      setBusy(false);
    }
  }

  async function savePort() {
    const port = Number(portInput);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setPortProblem('Enter a whole number from 1024 to 65535');
      return;
    }
    setPortProblem(null);
    const next = await apply({ port });
    setPortInput(String(next.port));
    if (!next.enabled) showToast(`Port ${next.port} saved. It is used once you let other programs start snippets.`);
    else if (next.running) showToast(`Listening on port ${next.port}`, 'success');
  }

  async function newToken() {
    setConfig(await window.electronAPI.regenerateTriggerToken());
    showToast('The old token stopped working. Put the new one wherever it was used.');
  }

  const failed = config.enabled && !config.running && !busy;
  const problem = portProblem ?? (failed ? `Port ${config.port} could not be opened, most likely because another program uses it. Enter another port and click Save.` : null);
  const target = state.snippets.find((s) => s.id === chosen) ?? state.filtered[state.selectedIndex] ?? state.snippets[0];
  const url = `http://127.0.0.1:${config.port}/run/${target ? encodeURIComponent(target.id) : '<snippetId>'}?token=${config.token}`;

  return (
    <section className="settings-group" aria-label="HTTP trigger">
      <div className="settings-line">
        <Toggle id="triggerEnabledToggle" checked={config.enabled} disabled={busy} onChange={(enabled) => void apply({ enabled })}>Let other programs start snippets</Toggle>
        <span className={config.running ? 'trigger-state' : 'trigger-state failed'} role="status">
          {config.enabled && !busy && <><span className={config.running ? 'status-dot ok' : 'status-dot error'} aria-hidden="true" />{config.running ? 'listening' : 'not listening'}</>}
        </span>
      </div>

      <div>
        <div className="trigger-fields">
          <div className="trigger-port">
            <label className="field-label" htmlFor="triggerPortInput">Port</label>
            <input
              id="triggerPortInput"
              type="number"
              min={1024}
              max={65535}
              className="field-input"
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? 'triggerPortInput-error' : undefined}
              value={portInput}
              onChange={(e) => { setPortInput(e.target.value); setPortProblem(null); }}
            />
          </div>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void savePort()}>Save</button>
          <div className="trigger-token">
            <label className="field-label" htmlFor="triggerToken">Token</label>
            <input id="triggerToken" type="text" className="field-input mono" readOnly value={config.token} />
          </div>
          <CopyButton label="Copy token" text={config.token} />
          <IconButton label="New token" hint="New token. The old one stops working at once." onClick={() => void newToken()}><RefreshCw /></IconButton>
        </div>
        <FieldError id="triggerPortInput" message={problem} />
      </div>

      <div>
        <div className="settings-line trigger-target">
          <span className="field-label" id="triggerAddressLabel">Address that starts</span>
          <SnippetPickerField value={target?.id ?? ''} onChange={setChosen} snippets={state.snippets} label="Address that starts" />
        </div>
        <div className="settings-line">
          <span className="trigger-address mono cut" aria-labelledby="triggerAddressLabel" data-tip-cut="">POST {url}</span>
          <CopyButton label="Copy address" text={url} />
        </div>
        <p className="field-hint">Copy it into the other program and have it sent as a POST request. Only this computer can reach it. Help says how to send values and how to run a group.</p>
      </div>
    </section>
  );
}
