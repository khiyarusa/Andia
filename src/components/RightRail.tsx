import { fa } from '../i18n/fa';
import { Icon, type IconName } from './Icon';

export type RailSection = 'pages' | 'components' | 'data' | 'logic' | 'templates' | 'output';

const items: { id: RailSection; icon: IconName; label: string }[] = [
  { id: 'pages', icon: 'pages', label: fa.rail.pages },
  { id: 'components', icon: 'components', label: fa.rail.components },
  { id: 'data', icon: 'data', label: fa.rail.data },
  { id: 'logic', icon: 'logic', label: fa.rail.logic },
  { id: 'templates', icon: 'templates', label: fa.rail.templates },
  { id: 'output', icon: 'output', label: fa.rail.output },
];

export function RightRail({
  active,
  onSelect,
  panelOpen,
  onTogglePanel,
}: {
  active: RailSection;
  onSelect: (id: RailSection) => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  return (
    <nav className="right-rail" aria-label={fa.a11y.rightRail}>
      <div className="rail-items">
        <button
          type="button"
          className={panelOpen ? 'rail-btn rail-agent active' : 'rail-btn rail-agent'}
          aria-pressed={panelOpen}
          title="ایجنت و جزئیات"
          onClick={onTogglePanel}
          data-testid="rail-agent"
        >
          <span className="rail-icon">
            <Icon name="sparkles" size={20} />
          </span>
          <span className="rail-label">ایجنت</span>
        </button>
        <span className="rail-sep" aria-hidden="true" />
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={active === item.id ? 'rail-btn active' : 'rail-btn'}
            aria-current={active === item.id ? 'page' : undefined}
            onClick={() => onSelect(item.id)}
            data-testid={`rail-${item.id}`}
          >
            <span className="rail-icon">
              <Icon name={item.icon} size={20} />
            </span>
            <span className="rail-label">{item.label}</span>
          </button>
        ))}
      </div>
      <div
        className="creator-corner"
        title="امین · تلگرام @mozrd · روبیکا @angosht0"
        data-testid="creator-corner"
      >
        <span className="creator-visible">ساختهٔ امین</span>
        <span className="sr-only">امین · تلگرام @mozrd · روبیکا @angosht0</span>
      </div>
    </nav>
  );
}
