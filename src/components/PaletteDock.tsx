import { Icon, type IconName } from './Icon';
import { PALETTE_ITEMS, type PaletteKind } from '../lib/componentFactory';

export function PaletteDock({
  onAdd,
  onDragStart,
  onDragEnd,
}: {
  onAdd: (kind: PaletteKind) => void;
  onDragStart?: (kind: PaletteKind) => void;
  onDragEnd?: () => void;
}) {
  return (
    <div className="palette-dock glass" aria-label="پالت جزءها">
      <span className="palette-title">اجزا</span>
      <div className="palette-items">
        {PALETTE_ITEMS.map((item) => (
          <button
            key={item.kind}
            type="button"
            className="palette-item"
            draggable
            data-testid={`palette-${item.kind.toLowerCase()}`}
            title={`${item.label} — بکش روی بوم یا کلیک کن`}
            aria-label={`افزودن ${item.label}`}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-andia-component', item.kind);
              e.dataTransfer.setData('text/plain', item.kind);
              e.dataTransfer.effectAllowed = 'copy';
              onDragStart?.(item.kind);
            }}
            onDragEnd={() => onDragEnd?.()}
            onClick={() => onAdd(item.kind)}
          >
            <Icon name={item.icon as IconName} size={17} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
