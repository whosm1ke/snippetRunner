// HttpTrigger.tsx — Settings → Automation: the local HTTP server other programs start snippets through.
import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { TriggerConfig } from '@shared/types';
import { FieldError } from '../../shared/FieldError';
import { InfoHint } from '../../shared/InfoHint';
import { showToast } from '../../../lib/toast';

export function HttpTrigger() {
  const [config, setConfig] = useState<(TriggerConfig & { running: boolean }) | null>(null);
  const [portInput, setPortInput] = useState('');
  const [portProblem, setPortProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);

  useEffect(() => {
    window.electronAPI.getTriggerConfig().then((c) => { setConfig(c); setPortInput(String(c.port)); });
  }, []);

  if (!config) return null;

  async function apply(patch: { enabled?: boolean; port?: number }) {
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

  async function toggle(enabled: boolean) {
    const next = await apply({ enabled });
    if (!next.enabled) showToast('Trigger server stopped');
    else if (next.running) showToast(`Trigger server listening on 127.0.0.1:${next.port}`);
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
    if (!next.enabled) showToast(`Port ${next.port} saved — it is used once you enable the trigger server`);
    else if (next.running) showToast(`Trigger server now on 127.0.0.1:${next.port}`);
  }

  const notRunning = config.enabled && !config.running;
  const portMessage =
    portProblem ?? (notRunning ? `The trigger server is not running: port ${config.port} could not be opened, most likely because another program uses it. Enter another port and click Save.` : null);
  const exampleUrl = `http://127.0.0.1:${config.port}/run/<snippetId>?token=${config.token}`;

  return (
    <div className="settings-section">
      <div className="settings-section-title">
        Triggers <InfoHint text="Run a snippet — or a whole saved Group — from outside the launcher with a local HTTP call. Loopback-only; never reachable over the network. See Settings → Help → &quot;HTTP triggers&quot; for the full request/response shapes." />
      </div>

      <label className="checkbox-row" htmlFor="triggerEnabledToggle">
        <input id="triggerEnabledToggle" type="checkbox" checked={config.enabled} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
        <span>
          Enable the trigger server{' '}
          {config.enabled && !busy && <span className="field-hint">({config.running ? 'running' : 'not running — see the port below'})</span>}
        </span>
      </label>

      <label className="field-label" htmlFor="triggerPortInput">Port</label>
      <div className="hotkey-row">
        <input
          id="triggerPortInput"
          type="number"
          className={'field-input hotkey-input' + (portMessage ? ' field-invalid' : '')}
          min={1024}
          max={65535}
          aria-invalid={portMessage ? true : undefined}
          aria-describedby={portMessage ? 'triggerPortInput-error' : undefined}
          value={portInput}
          onChange={(e) => { setPortInput(e.target.value); setPortProblem(null); }}
        />
        <button type="button" className="btn btn-small" disabled={busy} onClick={savePort}>
          Save
        </button>
      </div>
      <FieldError id="triggerPortInput" message={portMessage} />

      <label className="field-label">Token</label>
      <div className="hotkey-row">
        <input type="text" className="field-input hotkey-input" readOnly aria-label="Trigger token" value={config.token} />
        <button
          type="button"
          className="btn btn-small"
          title="Copy token"
          onClick={async () => {
            await window.electronAPI.copyText(config.token);
            setTokenCopied(true);
            setTimeout(() => setTokenCopied(false), 1200);
          }}
        >
          {tokenCopied ? <Check size={13} /> : <Copy size={13} />}
        </button>
        <button
          type="button"
          className="btn btn-small"
          title="Generate a new token (invalidates the old one immediately)"
          onClick={async () => {
            const next = await window.electronAPI.regenerateTriggerToken();
            setConfig(next);
            showToast('New trigger token generated — update anything using the old one');
          }}
        >
          <RefreshCw size={13} />
        </button>
      </div>

      <label className="field-label">Example</label>
      <div className="hotkey-row">
        <input type="text" className="field-input hotkey-input" readOnly aria-label="Example trigger URL" value={exampleUrl} />
        <button
          type="button"
          className="btn btn-small"
          title="Copy example URL"
          onClick={async () => {
            await window.electronAPI.copyText(exampleUrl);
            setUrlCopied(true);
            setTimeout(() => setUrlCopied(false), 1200);
          }}
        >
          {urlCopied ? <Check size={13} /> : <Copy size={13} />}
        </button>
      </div>
      <p className="field-hint">
        <code>POST</code> that URL with a real snippet id in place of <code>&lt;snippetId&gt;</code> (copy it from the snippet's Details
        panel), or <code>POST .../run-group/&lt;groupId&gt;</code> to trigger a whole saved Group instead — see Settings → Help →
        "HTTP triggers" for the full request/response shapes (query params, JSON body, group runs).
      </p>
    </div>
  );
}
