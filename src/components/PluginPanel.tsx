import { useState } from 'react';
import type { Json, PluginInstance, ProjectIr } from '../ir/types';
import {
  PLUGIN_CATALOG,
  buildPluginInstance,
  pluginCapabilities,
  pluginManifest,
  pluginVacancies,
  validatePluginInstance,
} from '../plugins/catalog';
import { Icon } from './Icon';

export function PluginPanel({
  ir,
  onInstall,
  onUpdate,
  onRemove,
  onSetting,
}: {
  ir: ProjectIr;
  onInstall: (plugin: PluginInstance) => void;
  onUpdate: (plugin: PluginInstance) => void;
  onRemove: (id: string) => void;
  onSetting: (id: string, key: string, value: Json) => void;
}) {
  const [errors, setErrors] = useState<string[]>([]);
  const installed = ir.plugins ?? [];
  const vacancies = pluginVacancies(ir);
  const caps = pluginCapabilities(ir);

  const install = (id: string) => {
    const manifest = pluginManifest(id);
    if (!manifest) return;
    const existing = installed.find((p) => p.id === id);
    const draft = buildPluginInstance(manifest, existing?.settings ?? {});
    const issues = validatePluginInstance(draft);
    setErrors(issues);
    if (issues.length) return;
    if (existing) onUpdate(draft);
    else onInstall(draft);
  };

  const toggleEnabled = (plugin: PluginInstance) => {
    onUpdate({ ...plugin, enabled: !plugin.enabled });
  };

  return (
    <section className="library-group plugin-panel" data-testid="plugin-panel">
      <h4>افزونه‌های سیستم آماده</h4>
      <p className="library-intro">
        هر افزونه قبل از نصب مجوز، دسترسی و تنظیماتش را روشن اعلام می‌کند؛ نصب و حذف و به‌روزرسانی از
        Command Bus می‌گذرد، Diff و Undo دارد و هر کارش با کد سفارشی Kotlin/Compose هم ممکن است.
      </p>
      <div className="custom-summary" data-testid="plugin-summary">
        نصب‌شده: {installed.length} از {PLUGIN_CATALOG.length} · قابلیت‌ها: {caps.length ? caps.join('، ') : 'هیچ'}
      </div>
      {vacancies.length > 0 && (
        <ul className="plugin-vacancies" data-testid="plugin-vacancies">
          {vacancies.map((v, i) => (
            <li key={`${v.pluginId}-${v.nodeId}-${i}`}>
              <strong>{v.pluginName} نصب نیست:</strong> {v.message}
            </li>
          ))}
        </ul>
      )}
      {errors.length > 0 && (
        <ul className="custom-errors" data-testid="plugin-errors">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      <ul className="plugin-list" data-testid="plugin-list">
        {PLUGIN_CATALOG.map((manifest) => {
          const current = installed.find((p) => p.id === manifest.id);
          const outdated = Boolean(current && current.version !== manifest.version);
          return (
            <li key={manifest.id} className="plugin-item" data-testid={`plugin-${manifest.id}`}>
              <div className="plugin-head">
                <div>
                  <strong>{manifest.name}</strong>
                  <small>
                    {manifest.category} · نسخه‌ی {manifest.version}
                  </small>
                </div>
                <span className={current ? 'status-pill' : 'status-pill working'}>
                  {current ? (current.enabled ? 'نصب و روشن' : 'خاموش') : 'نصب‌نشده'}
                </span>
              </div>
              <p className="insp-note">{manifest.summary}</p>
              <div className="plugin-perms" data-testid={`plugin-perms-${manifest.id}`}>
                مجوزها:{' '}
                {manifest.permissions.length ? manifest.permissions.join('، ') : 'هیچ مجوز اندرویدی لازم نیست'}
              </div>
              <details className="plugin-settings-preview">
                <summary>تنظیمات اعلام‌شده قبل از نصب ({manifest.settings.length})</summary>
                <ul>
                  {manifest.settings.map((s) => (
                    <li key={s.key}>
                      <strong>{s.label}</strong>: {s.hint} (پیش‌فرض: {String(s.default)})
                    </li>
                  ))}
                </ul>
              </details>
              {current && (
                <div className="plugin-settings">
                  {manifest.settings.map((def) => {
                    const value = current.settings[def.key] ?? def.default;
                    if (def.kind === 'bool') {
                      return (
                        <label key={def.key} className="plugin-check">
                          <input
                            type="checkbox"
                            checked={Boolean(value)}
                            onChange={(e) => onSetting(manifest.id, def.key, e.target.checked)}
                            data-testid={`plugin-setting-${manifest.id}-${def.key}`}
                          />
                          <span>{def.label}</span>
                        </label>
                      );
                    }
                    return (
                      <label key={def.key} className="insp-field">
                        <span className="insp-label">{def.label}</span>
                        <input
                          className="insp-input"
                          dir={def.kind === 'number' || def.key === 'gatewayUrl' ? 'ltr' : undefined}
                          type={def.kind === 'number' ? 'number' : 'text'}
                          value={String(value)}
                          onChange={(e) =>
                            onSetting(manifest.id, def.key, def.kind === 'number' ? Number(e.target.value) : e.target.value)
                          }
                          data-testid={`plugin-setting-${manifest.id}-${def.key}`}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
              <div className="key-actions">
                {!current && (
                  <button type="button" className="mini-btn" onClick={() => install(manifest.id)} data-testid={`plugin-install-${manifest.id}`}>
                    <Icon name="plus" size={14} />
                    نصب با اعلام مجوز
                  </button>
                )}
                {current && outdated && (
                  <button type="button" className="mini-btn" onClick={() => install(manifest.id)} data-testid={`plugin-update-${manifest.id}`}>
                    به‌روزرسانی به {manifest.version}
                  </button>
                )}
                {current && (
                  <button type="button" className="mini-btn" onClick={() => toggleEnabled(current)} data-testid={`plugin-toggle-${manifest.id}`}>
                    {current.enabled ? 'خاموش کردن' : 'روشن کردن'}
                  </button>
                )}
                {current && (
                  <button type="button" className="mini-btn danger" onClick={() => onRemove(manifest.id)} data-testid={`plugin-remove-${manifest.id}`}>
                    حذف افزونه
                  </button>
                )}
              </div>
              <details className="dsl-guide">
                <summary>همین کار با کد سفارشی</summary>
                <pre dir="ltr" className="key-payload">{manifest.codeTemplate}</pre>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
