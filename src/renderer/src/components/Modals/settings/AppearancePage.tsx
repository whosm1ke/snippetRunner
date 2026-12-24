// AppearancePage.tsx — Settings → Appearance. Every field is useUiStore.ts's.
import { useUiStore, type Theme, type Density } from '../../../store/useUiStore';

const ACCENT_PRESETS = ['#6e8bff', '#8a63f2', '#ff6bcb', '#ff6b6b', '#f5a623', '#e0c341', '#4bd08b', '#3fc7c7'];

function SegmentedControl<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.value} className={'segmented-btn' + (value === o.value ? ' active' : '')} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function AppearancePage() {
  const ui = useUiStore();
  return (
    <div className="settings-section">
      <div className="settings-section-title">Appearance</div>

      <label className="field-label">Theme</label>
      <SegmentedControl
        label="Theme"
        value={ui.theme}
        onChange={ui.setTheme}
        options={
          [
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ] as { value: Theme; label: string }[]
        }
      />

      <label className="field-label">Accent color</label>
      <div className="swatch-row">
        {ACCENT_PRESETS.map((hex) => (
          <button
            type="button"
            key={hex}
            className={'color-swatch' + (ui.accentColor === hex ? ' active' : '')}
            style={{ background: hex }}
            title={hex}
            aria-label={`Accent color ${hex}`}
            aria-pressed={ui.accentColor === hex}
            onClick={() => ui.setAccentColor(hex)}
          />
        ))}
      </div>
      <div className="accent-custom-row">
        <input type="color" className="color-input" aria-label="Custom accent color" value={ui.accentColor || '#6e8bff'} onChange={(e) => ui.setAccentColor(e.target.value)} />
        <span className="field-hint">Custom</span>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => ui.setAccentColor(null)}>
          Reset
        </button>
      </div>

      <label className="field-label">Density</label>
      <SegmentedControl
        label="Density"
        value={ui.density}
        onChange={ui.setDensity}
        options={
          [
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'spacious', label: 'Spacious' },
          ] as { value: Density; label: string }[]
        }
      />

      <label className="field-label" htmlFor="blurSlider">
        Background blur <span className="field-hint">{ui.blur}px</span>
      </label>
      <input type="range" id="blurSlider" className="slider" min={0} max={40} step={2} value={ui.blur} onChange={(e) => ui.setBlur(Number(e.target.value))} />

      <label className="field-label" htmlFor="scaleSlider">
        UI scale <span className="field-hint">{ui.uiScale}%</span>
      </label>
      <input type="range" id="scaleSlider" className="slider" min={85} max={125} step={5} value={ui.uiScale} onChange={(e) => ui.setUiScale(Number(e.target.value))} />
    </div>
  );
}
