import type { ProjectIr } from '../ir/types';
import {
  FONT_STACKS,
  THEME_PRESETS,
  assetLibrarySummary,
  planAssetOptimization,
} from '../theme/presets';
import { Icon } from './Icon';

export function ThemePanel({
  ir,
  onApplyPreset,
  onSetFont,
}: {
  ir: ProjectIr;
  onApplyPreset: (presetId: string) => void;
  onSetFont: (family: string) => void;
}) {
  const summary = assetLibrarySummary(ir.assets);
  return (
    <div className="theme-panel" data-testid="theme-panel">
      <section className="library-group">
        <h4>تم آماده</h4>
        <div className="theme-preset-grid">
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={ir.theme.colors.light.primary.toLowerCase() === preset.seed ? 'theme-preset active' : 'theme-preset'}
              onClick={() => onApplyPreset(preset.id)}
              title={preset.hint}
              data-testid={`theme-preset-${preset.id}`}
            >
              <span className="theme-swatch" style={{ background: preset.seed }}>
                <i style={{ background: 'rgba(255,255,255,0.85)' }} />
              </span>
              <strong>{preset.name}</strong>
              <small>{preset.hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="library-group">
        <h4>فونت</h4>
        <div className="theme-font-list">
          {FONT_STACKS.map((font) => (
            <button
              key={font.id}
              type="button"
              className={ir.theme.fontFamily === font.id ? 'theme-font active' : 'theme-font'}
              onClick={() => onSetFont(font.id)}
              data-testid={`theme-font-${font.id}`}
            >
              <Icon name={ir.theme.fontFamily === font.id ? 'check' : 'text'} size={15} />
              <span>
                <strong>{font.label}</strong>
                <small>{font.note}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="library-group">
        <h4>دارایی‌ها ({ir.assets.length}) · {Math.round(summary.totalBytes / 1024)} کیلوبایت</h4>
        {summary.optimizable > 0 && (
          <p className="theme-asset-note">{summary.optimizable} دارایی قابل بهینه‌سازی است.</p>
        )}
        <ul className="theme-assets">
          {ir.assets.map((asset) => {
            const plan = planAssetOptimization(asset);
            return (
              <li key={asset.id} className={`asset-${plan.action}`}>
                <div>
                  <strong>{asset.name}</strong>
                  <small>
                    {asset.kind} · {asset.width}×{asset.height} · {Math.max(1, Math.round(asset.sizeBytes / 1024))}KB
                  </small>
                  <small>{plan.reason}</small>
                </div>
                <span className="asset-badge">
                  {plan.action === 'keep' ? 'مناسب' : plan.action === 'resize' ? 'تغییر اندازه' : plan.action === 'compress' ? 'فشرده‌سازی' : 'رد'}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
