import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../src/lib/contrast';
import { formatNumberFa, formatToman, toPersianDigits } from '../src/lib/format';
import { previewTokens, uiTokens } from '../src/theme/tokens';

describe('کنتراست توکن‌های طراحی', () => {
  const uiPairs: [string, string, string][] = [
    ['ink', 'bg', 'متن اصلی روی زمینه'],
    ['ink', 'surface', 'متن اصلی روی سطح'],
    ['ink-soft', 'surface', 'متن فرعی روی سطح'],
    ['ink-soft', 'surface-2', 'متن فرعی روی سطح دوم'],
    ['ink-faint', 'surface', 'متن کم‌رنگ روی سطح'],
    ['ink-faint', 'surface-2', 'متن کم‌رنگ روی سطح دوم'],
    ['on-primary', 'primary', 'متن روی دکمه‌ی اصلی'],
    ['primary', 'surface', 'متن اصلی رنگی روی سطح'],
    ['primary', 'primary-soft', 'متن فعال ریل'],
    ['danger', 'surface', 'متن خطر روی سطح'],
    ['success', 'surface', 'متن موفقیت روی سطح'],
    ['accent-ink', 'accent-soft', 'متن روی نشان گرم'],
  ];

  for (const mode of ['light', 'dark'] as const) {
    it(`جفت‌های رابط در تم ${mode} دست‌کم ۴.۵ به ۱ کنتراست دارند`, () => {
      for (const [fg, bg, label] of uiPairs) {
        const ratio = contrastRatio(uiTokens[mode][fg], uiTokens[mode][bg]);
        expect(ratio, `${mode} ${label} (${fg}/${bg})`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`پالت پیش‌نمایش در تم ${mode} خوانا است`, () => {
      const p = previewTokens[mode];
      const pairs: [string, string][] = [
        [p['pv-ink'], p['pv-bg']],
        [p['pv-ink'], p['pv-surface']],
        [p['pv-soft'], p['pv-surface']],
        [p['pv-soft'], p['pv-bg']],
        [p['pv-on-primary'], p['pv-primary']],
        [p['pv-primary'], p['pv-surface']],
        [p['pv-primary'], p['pv-bg']],
        [p['pv-accent-ink'], p['pv-accent-soft']],
      ];
      for (const [fg, bg] of pairs) {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe('قالب‌بندی فارسی', () => {
  it('ارقام و تومان را فارسی و با جداکننده‌ی درست نشان می‌دهد', () => {
    expect(toPersianDigits('1404')).toBe('۱۴۰۴');
    expect(formatNumberFa(1234567)).toBe('۱٬۲۳۴٬۵۶۷');
    expect(formatToman(185000)).toBe('۱۸۵٬۰۰۰ تومان');
    expect(formatToman(0)).toBe('۰ تومان');
    expect(formatToman(-2500)).toBe('-۲٬۵۰۰ تومان');
  });
});
