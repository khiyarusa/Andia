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

export const INPUT_LIBRARY: LibraryItem[] = [
  { kind: 'NumberField', label: 'ورودی عدد و پول', icon: 'input', hint: 'عدد فارسی و لاتین؛ واحد تومان و بازه', group: 'ورودی و فرم' },
  { kind: 'DateField', label: 'تاریخ شمسی', icon: 'receipt', hint: 'تاریخ شمسی یا میلادی با اعتبارسنجی', group: 'ورودی و فرم' },
  { kind: 'Toggle', label: 'کلید روشن/خاموش', icon: 'check', hint: 'وضعیت فقط با رنگ گفته نمی‌شود', group: 'ورودی و فرم' },
  { kind: 'Slider', label: 'اسلایدر', icon: 'toggle', hint: 'بازه و گام با نمایش مقدار عددی', group: 'ورودی و فرم' },
  { kind: 'RadioGroup', label: 'گروه رادیویی', icon: 'check', hint: 'چند گزینه با انتخاب یکی', group: 'ورودی و فرم' },
  { kind: 'FileField', label: 'انتخاب فایل', icon: 'download', hint: 'فقط فایل انتخاب‌شده با سقف حجم', group: 'ورودی و فرم' },
];

export const MEDIA_LIBRARY: LibraryItem[] = [
  { kind: 'Image', label: 'تصویر', icon: 'image', hint: 'اندازه‌ی نمایش، برش و کش با حالت خطای طراحی‌شده', group: 'نمایش و رسانه' },
  { kind: 'Video', label: 'ویدیو', icon: 'play', hint: 'پخش با کنترل و پوستر', group: 'نمایش و رسانه' },
  { kind: 'Audio', label: 'صدا', icon: 'send', hint: 'پخش صوت با موج و زمان', group: 'نمایش و رسانه' },
  { kind: 'Chart', label: 'نمودار', icon: 'data', hint: 'نمودار میله‌ای یا خطی از داده یا مقدار', group: 'نمایش و رسانه' },
  { kind: 'Calendar', label: 'تقویم شمسی', icon: 'receipt', hint: 'تقویم شمسی و میلادی با انتخاب روز', group: 'نمایش و رسانه' },
];

export const NATIVE_LIBRARY: LibraryItem[] = [
  { kind: 'CameraCapture', label: 'گرفتن عکس', icon: 'image', hint: 'دوربین با فشرده‌سازی هوشمند و جایگزین گالری', group: 'نیتیو و رسانه' },
  { kind: 'GalleryPicker', label: 'انتخاب از گالری', icon: 'image', hint: 'فقط عکس انتخاب‌شده با پیش‌نمایش', group: 'نیتیو و رسانه' },
  { kind: 'FilePicker', label: 'انتخاب فایل', icon: 'download', hint: 'دسترسی فقط به فایل انتخاب‌شده', group: 'نیتیو و رسانه' },
  { kind: 'ShareButton', label: 'اشتراک‌گذاری', icon: 'share', hint: 'فرستادن متن یا فایل به برنامه‌های دیگر', group: 'نیتیو و رسانه' },
  { kind: 'LocationMap', label: 'نقشه و موقعیت', icon: 'location', hint: 'موقعیت فعلی، نشانگر، فاصله و نقشه‌ی آفلاین', group: 'نیتیو و رسانه' },
  { kind: 'SensorMonitor', label: 'حسگرها', icon: 'phone', hint: 'باتری، شبکه، نور و حرکت با مصرف کمینه', group: 'نیتیو و رسانه' },
  { kind: 'NotificationPanel', label: 'اعلان و یادآوری', icon: 'history', hint: 'کانال، اجازه‌ی اندروید ۱۳، زمان‌بندی و باز شدن صفحه', group: 'نیتیو و رسانه' },
  { kind: 'PaymentPanel', label: 'پرداخت داخل اپ', icon: 'receipt', hint: 'سبد، مبلغ تومان، درگاه امن، رسید و حالت ناموفق', group: 'نیتیو و رسانه' },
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
