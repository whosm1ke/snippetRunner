// StateIcon.tsx — how a run stands, as one of seven shapes (base.css's
// .status-dot). The same set everywhere: the list, results of a batch or
// pipeline, run history.

export type RunState = 'idle' | 'running' | 'ok' | 'error' | 'waiting' | 'warning' | 'skipped';

const LABEL: Record<RunState, string> = {
  idle: 'Not run yet',
  running: 'Running',
  ok: 'Succeeded',
  error: 'Failed',
  waiting: 'Waiting for you',
  warning: 'Needs attention',
  skipped: 'Not run',
};

export function StateIcon({ state, label = LABEL[state], size }: { state: RunState; label?: string; size?: number }) {
  return <span className={`status-dot ${state}`} role="img" aria-label={label} style={size ? { width: size, height: size } : undefined} />;
}
