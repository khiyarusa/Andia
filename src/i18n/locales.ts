// چندزبانه، RTL و دسترس‌پذیری اپ خروجی (مرحله ۲۵)
import type { ProjectIr } from '../ir/types';
import { contrast } from '../ir/validate';

export interface LanguageDef {
  code: string;
  name: string;
  dir: 'rtl' | 'ltr';
  sample: string;
}

export const LANGUAGES: LanguageDef[] = [
  { code: 'fa', name: 'فارسی', dir: 'rtl', sample: 'سلام' },
  { code: 'en', name: 'English', dir: 'ltr', sample: 'Hello' },
  { code: 'ar', name: 'العربية', dir: 'rtl', sample: 'مرحبا' },
  { code: 'tr', name: 'Türkçe', dir: 'ltr', sample: 'Merhaba' },
];

export function languageDef(code: string): LanguageDef | undefined {
  return LANGUAGES.find((l) => l.code === code);
}

export function localeDir(ir: ProjectIr, code?: string): 'rtl' | 'ltr' {
  const c = code ?? ir.i18n.defaultLocale;
  return ir.i18n.locales.find((l) => l.code === c)?.dir === 'ltr' ? 'ltr' : 'rtl';
}

export function missingTranslations(ir: ProjectIr): { locale: string; keys: string[] }[] {
  const base = ir.i18n.strings[ir.i18n.defaultLocale] ?? {};
  return ir.i18n.locales
    .filter((l) => l.code !== ir.i18n.defaultLocale)
    .map((l) => {
      const map = ir.i18n.strings[l.code] ?? {};
      return { locale: l.code, keys: Object.keys(base).filter((k) => !map[k]) };
    })
    .filter((m) => m.keys.length > 0);
}

/** ترجمه‌ی جایگزین: اگر کلید در زبان جاری نبود، زبان پیش‌فرض و بعد خود کلید. */
export function translate(ir: ProjectIr, key: string, locale?: string): string {
  const loc = locale ?? ir.i18n.defaultLocale;
  return ir.i18n.strings[loc]?.[key] ?? ir.i18n.strings[ir.i18n.defaultLocale]?.[key] ?? key;
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
function faDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

export function formatNumberLocal(value: number, locale = 'fa'): string {
  const rounded = Math.round(value * 100) / 100;
  if (locale === 'fa') return faDigits(rounded.toLocaleString('en-US')).replace(/,/g, '٬');
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : locale).format(rounded);
  } catch {
    return String(rounded);
  }
}

export function formatMoneyLocal(value: number, locale = 'fa'): string {
  const n = formatNumberLocal(value, locale);
  if (locale === 'fa') return `${n} تومان`;
  if (locale === 'ar') return `${n} ريال`;
  if (locale === 'tr') return `${n} TL`;
  return `${n} Toman`;
}

/** تاریخ محلی: شمسی برای فارسی، میلادی برای بقیه. */
export function formatDateLocal(isoDate: string, locale = 'fa', calendar: 'jalali' | 'gregorian' = locale === 'fa' ? 'jalali' : 'gregorian'): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const [, y, m, d] = match;
  if (calendar === 'gregorian') {
    if (locale === 'fa') return faDigits(`${y}/${m}/${d}`);
    try {
      return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));
    } catch {
      return `${y}-${m}-${d}`;
    }
  }
  try {
    const fmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
    return fmt.format(new Date(`${isoDate}T00:00:00Z`));
  } catch {
    // تبدیل ریاضی ساده‌ی میلادی به شمسی وقتی Intl تقویم فارسی ندارد
    return faDigits(gregorianToJalali(Number(y), Number(m), Number(d)));
  }
}

function gregorianToJalali(gy: number, gm: number, gd: number): string {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  const gy2 = gy <= 1600 ? gy - 621 : gy - 1600;
  const leap = gm > 2 && gy % 4 === 0 && (gy % 100 !== 0 || gy % 400 === 0) ? 1 : 0;
  const days = 365 * gy2 + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) - 80 + gd + g_d_m[gm - 1] + leap;
  jy += 33 * Math.floor(days / 12053);
  let rem = days % 12053;
  jy += 4 * Math.floor(rem / 1461);
  rem %= 1461;
  if (rem > 365) {
    jy += Math.floor((rem - 1) / 365);
    rem = (rem - 1) % 365;
  }
  const jm = rem < 186 ? 1 + Math.floor(rem / 31) : 7 + Math.floor((rem - 186) / 30);
  const jd = 1 + (rem < 186 ? rem % 31 : (rem - 186) % 30);
  return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}

export interface A11yIssue {
  code: string;
  message: string;
  nodeId?: string;
  pageId?: string;
}

const TOUCHABLE = new Set(['Button', 'TextField', 'Select', 'NumberField', 'DateField', 'Toggle', 'Slider', 'RadioGroup', 'FileField', 'CameraCapture', 'GalleryPicker', 'FilePicker', 'ShareButton']);

/** ممیزی دسترس‌پذیری خروجی: کنتراست، اندازه‌ی لمس، برچسب و متن جاافتاده. */
export function auditAccessibility(ir: ProjectIr): A11yIssue[] {
  const issues: A11yIssue[] = [];
  for (const mode of ['light', 'dark'] as const) {
    const c = ir.theme.colors[mode];
    for (const [fg, bg] of [['ink', 'background'], ['ink', 'surface'], ['onPrimary', 'primary'], ['inkSoft', 'surface']] as const) {
      const ratio = contrast(c[fg], c[bg]);
      if (ratio !== null && ratio < 4.5) issues.push({ code: 'a11y.contrast', message: `کنتراست ${fg}/${bg} در تم ${mode} کم است.` });
    }
  }
  for (const m of missingTranslations(ir)) {
    issues.push({ code: 'a11y.translation', message: `ترجمه‌ی ${m.keys.length} متن برای زبان ${m.locale} جا افتاده است.` });
  }
  const short = ir.i18n.locales.find((l) => l.dir === 'rtl' && !ir.i18n.strings[l.code]);
  if (short) issues.push({ code: 'a11y.rtlStrings', message: `متن‌های زبان راست‌به‌چپ ${short.code} خالی است.` });
  for (const page of ir.pages) {
    const walk = (node: ProjectIr['pages'][number]['root']) => {
      if (TOUCHABLE.has(node.type)) {
        const hasLabel = typeof node.props.labelKey === 'string' || typeof node.props.a11yLabelKey === 'string' || typeof node.props.titleKey === 'string' || typeof node.props.textKey === 'string';
        if (!hasLabel) issues.push({ code: 'a11y.label', message: `جزء ${node.type} برچسب خواننده‌ی صفحه ندارد.`, nodeId: node.id, pageId: page.id });
        const small = node.props.touchTarget;
        if (typeof small === 'number' && small < 48) issues.push({ code: 'a11y.touch', message: 'اندازه‌ی لمس کمتر از ۴۸ است.', nodeId: node.id, pageId: page.id });
      }
      node.children.forEach(walk);
    };
    walk(page.root);
  }
  return issues;
}

export function fontScaleStyle(scale: number): { fontSize: string; lineHeight: string } {
  const s = Math.max(0.85, Math.min(2, scale));
  return { fontSize: `${Math.round(s * 15)}px`, lineHeight: `${Math.round(s * 25)}px` };
}

export function fillLocaleStrings(ir: ProjectIr, code: string, name: string, dir: 'rtl' | 'ltr', translations: Record<string, string>): ProjectIr {
  const copy = JSON.parse(JSON.stringify(ir)) as ProjectIr;
  const def = languageDef(code) ?? { code, name, dir, sample: '' };
  if (!copy.i18n.locales.some((l) => l.code === code)) copy.i18n.locales.push({ code, name: name || def.name, dir });
  copy.i18n.strings[code] = { ...(copy.i18n.strings[copy.i18n.defaultLocale] ?? {}), ...translations };
  return copy;
}

/** ساخت خودکار نقشه‌ی ترجمه‌ی انگلیسی برای متن‌های فروشگاه (نمونه‌ی الگو). */
export const EN_SAMPLE: Record<string, string> = {
  'home.eyebrow': 'Fresh arrival',
  'home.title': 'Home tea & treats',
  'home.subtitle': 'Fresh tea, mountain honey and real saffron; delivered to your door.',
  'home.cta': 'See products',
};
