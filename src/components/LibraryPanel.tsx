import { Icon, type IconName } from './Icon';
import type { PaletteKind } from '../lib/componentFactory';

export interface LibraryItem {
  kind: PaletteKind;
  label: string;
  icon: IconName;
  hint: string;
  group: string;
}

export const LAYOUT_LIBRARY: LibraryItem[] = [
  { kind: 'Section', label: 'بخش', icon: 'components', hint: 'عنوان و فاصله‌ی منظم دور چند جزء', group: 'چیدمان' },
  { kind: 'Stack', label: 'روی‌هم', icon: 'card', hint: 'چند جزء روی هم برای نشان یا عکس تمام‌صفحه', group: 'چیدمان' },
  { kind: 'Divider', label: 'خط جداکننده', icon: 'minus', hint: 'فاصله‌ی بصری بین دو قسمت', group: 'چیدمان' },
  { kind: 'Spacer', label: 'فاصله', icon: 'safeArea', hint: 'فضای خالی کنترل‌شده بین اجزا', group: 'چیدمان' },
  { kind: 'Card', label: 'کارت', icon: 'card', hint: 'قاب گوشه‌گرد برای گروه‌بندی محتوا', group: 'چیدمان' },
  { kind: 'Skeleton', label: 'جای‌نگهدار', icon: 'data', hint: 'نمایش بارگذاری قبل از رسیدن داده', group: 'حالت‌ها' },
  { kind: 'EmptyState', label: 'حالت خالی', icon: 'shop', hint: 'پیام انسانی وقتی هنوز چیزی نیست', group: 'حالت‌ها' },
  { kind: 'ErrorState', label: 'حالت خطا', icon: 'close', hint: 'پیام روشن وقتی چیزی خراب شد', group: 'حالت‌ها' },
];

export function LibraryPanel({
  items,
  onAdd,
}: {
  items: LibraryItem[];
  onAdd: (kind: PaletteKind) => void;
}) {
  const groups = Array.from(new Set(items.map((i) => i.group)));
  return (
    <div className="library-panel" data-testid="library-panel">
      <p className="library-intro">
        جزءها را انتخاب کن و روی بوم بگذار؛ همه‌چیز بعدش در بازرس قابل تغییر است.
      </p>
      {groups.map((group) => (
        <section key={group} className="library-group">
          <h4>{group}</h4>
          <div className="library-grid">
            {items
              .filter((i) => i.group === group)
              .map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  className="library-card"
                  onClick={() => onAdd(item.kind)}
                  data-testid={`library-add-${item.kind.toLowerCase()}`}
                  title={item.hint}
                >
                  <span className="library-icon">
                    <Icon name={item.icon} size={18} />
                  </span>
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </button>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
