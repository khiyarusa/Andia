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
}: {
  active: RailSection;
  onSelect: (id: RailSection) => void;
}) {
  return (
    <nav className="right-rail" aria-label={fa.a11y.rightRail}>
      <div className="rail-items">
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
      <div className="creator-corner" title="سازنده" data-testid="creator-corner">
        امین · <br />
        تلگرام @mozrd · <br />
        روبیکا @angosht0
      </div>
    </nav>
  );
}
