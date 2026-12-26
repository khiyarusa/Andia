import type { ProjectIr } from '../ir/types';
import { CAPABILITY_CATALOG, capabilityReport, validateCapability } from '../native/capabilities';
import { Icon } from './Icon';

export function NativePanel({
  ir,
  onToggle,
}: {
  ir: ProjectIr;
  onToggle: (kind: string, enabled: boolean) => void;
}) {
  const report = capabilityReport(ir);
  return (
    <div className="native-panel" data-testid="native-panel">
      <section className="library-group">
        <h4>قابلیت‌های نیتیو</h4>
        <p className="library-intro">{report.lines.join(' · ')}</p>
        <div className="native-list">
          {CAPABILITY_CATALOG.map((def) => {
            const cap = ir.native.capabilities.find((c) => c.kind === def.kind);
            const enabled = Boolean(cap?.enabled);
            const issues = cap ? validateCapability(cap) : [];
            return (
              <div key={def.kind} className={enabled ? 'native-item on' : 'native-item'}>
                <div className="native-info">
                  <strong>{def.label}</strong>
                  <small>{def.humanPermissions}</small>
                  {issues.length > 0 && <small className="native-err">{issues[0]}</small>}
                </div>
                <button
                  type="button"
                  className={enabled ? 'mini-btn active' : 'mini-btn'}
                  onClick={() => onToggle(def.kind, !enabled)}
                  data-testid={`native-toggle-${def.kind}`}
                  aria-pressed={enabled}
                >
                  <Icon name={enabled ? 'check' : 'plus'} size={13} />
                  {enabled ? 'روشن' : 'خاموش'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
