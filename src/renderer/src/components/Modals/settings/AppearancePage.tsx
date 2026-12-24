// AppearancePage.tsx — Settings → Appearance. Every field is useUiStore.ts's;
// lib/appearance.ts puts a change on the page at once.
import type { CSSProperties } from 'react';
import { DEFAULT_ACCENT } from '../../../lib/accent';
import { useUiStore, type Theme, type Density } from '../../../store/useUiStore';
import { Setting } from './Setting';

const ACCENTS = [DEFAULT_ACCENT, '#6e8bff', '#8a63f2', '#ff6bcb', '#ff6b6b', '#f5a623', '#e0c341', '#4bd08b', '#3fc7c7'];
const THEMES: Record<Theme, string> = { dark: 'Dark', light: 'Light', system: 'System' };
const DENSITIES: Record<Density, string> = { compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious' };

function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={name}>
      {(Object.keys(options) as T[]).map((o) => (
        <button type="button" key={o} className={value === o ? 'segmented-btn active' : 'segmented-btn'} aria-pressed={value === o} onClick={() => onChange(o)}>
          {options[o]}
        </button>
      ))}
    </div>
  );
}

function Slider({ id, value, min, max, step, unit, onChange }: { id: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  const fill = { '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <>
      <input type="range" id={id} min={min} max={max} step={step} value={value} style={fill} aria-valuetext={`${value}${unit}`} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-value">{value}{unit}</span>
    </>
  );
}

function AccentColor() {
  const { accentColor, setAccentColor } = useUiStore();
  const chosen = (accentColor || DEFAULT_ACCENT).toLowerCase();
  return (
    <>
      <div className="swatches" role="group" aria-label="Accent color">
        {ACCENTS.map((hex) => (
          <button type="button" key={hex} className="swatch" style={{ background: hex }} aria-label={hex === DEFAULT_ACCENT ? `${hex}, the default` : hex} data-tip={hex} aria-pressed={chosen === hex} onClick={() => setAccentColor(hex)} />
        ))}
        {/* A color of the user's own joins the row, so there is always one marked */}
        {!ACCENTS.includes(chosen) && <label htmlFor="accentCustom" className="swatch chosen" style={{ background: chosen }} data-tip={chosen} />}
      </div>
      <div className="swatch-actions">
        <label className="btn">
          Custom…
          <input type="color" id="accentCustom" className="visually-hidden" aria-label="Custom accent color" value={chosen} onChange={(e) => setAccentColor(e.target.value)} />
        </label>
        <button type="button" className="btn" onClick={() => setAccentColor(null)}>Reset</button>
      </div>
    </>
  );
}

export function AppearancePage() {
  const ui = useUiStore();
  return (
    <>
      <Setting name="Theme"><Choice name="Theme" value={ui.theme} options={THEMES} onChange={ui.setTheme} /></Setting>
      <Setting name="Accent color"><AccentColor /></Setting>
      <Setting name="Density"><Choice name="Density" value={ui.density} options={DENSITIES} onChange={ui.setDensity} /></Setting>
      <Setting name="Interface scale" htmlFor="scaleSlider"><Slider id="scaleSlider" value={ui.uiScale} min={85} max={125} step={5} unit="%" onChange={ui.setUiScale} /></Setting>
      <Setting name="Background blur" htmlFor="blurSlider"><Slider id="blurSlider" value={ui.blur} min={0} max={40} step={2} unit=" px" onChange={ui.setBlur} /></Setting>
    </>
  );
}
