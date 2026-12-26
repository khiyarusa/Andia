// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { TEMPLATE_GALLERY } from '../src/templates/catalog';
import {
  LARGE_FONT_SCALE,
  MIN_TOUCH_DP,
  auditAccessibility,
  auditContrast,
  auditLanguage,
  screenReaderTraversal,
} from '../src/a11y/audit';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('ممیزی دسترس‌پذیری و زبان (مرحله ۵۵)', () => {
  it('قرارداد: قالب فروشگاه قبول می‌شود و پیمایش خواننده‌ی صفحه برچسب دارد', () => {
    const ir = base();
    const report = auditAccessibility(ir);
    expect(report.passed, report.issues.map((i) => i.message).join(' | ')).toBe(true);
    expect(report.critical).toBe(0);
    expect(report.labelsChecked).toBeGreaterThan(5);
    expect(report.contrastChecked).toBeGreaterThanOrEqual(10);
    expect(report.stringsChecked).toBeGreaterThan(10);
    expect(report.minTouchDp).toBe(MIN_TOUCH_DP);
    expect(report.largeFontScale).toBe(LARGE_FONT_SCALE);
    expect(report.summary).toContain('قبول');
    const order = screenReaderTraversal(ir, 'page_home');
    expect(order.length).toBeGreaterThan(3);
    expect(order.some((e) => e.role === 'button')).toBe(true);
    expect(order.every((e) => e.label.trim().length > 0)).toBe(true);
  });

  it('قرارداد: همه‌ی ۱۱ قالب گالری ممیزی دسترس‌پذیری را رد نمی‌کنند', () => {
    for (const entry of TEMPLATE_GALLERY) {
      const ir = entry.build();
      const report = auditAccessibility(ir);
      expect(report.passed, `${entry.id}: ${report.issues.filter((i) => i.severity === 'critical').map((i) => i.message).join(' | ')}`).toBe(true);
      expect(screenReaderTraversal(ir).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('خطاها: کلید گم‌شده، متن AIزده و کنتراست پایین و فونت ریز گرفته می‌شود', () => {
    const ir = base();
    ir.i18n.strings[ir.i18n.defaultLocale].ai_note = 'به عنوان یک هوش مصنوعی، امیدوارم کمک کند.';
    delete ir.i18n.strings[ir.i18n.defaultLocale]['home.cta'];
    const lang = auditLanguage(ir);
    expect(lang.issues.some((i) => i.code === 'a11y.stringMissing')).toBe(true);
    expect(lang.issues.some((i) => i.code === 'a11y.aiTone')).toBe(true);
    expect(auditAccessibility(ir).passed).toBe(false);

    const badTheme = base();
    badTheme.theme.colors.light.ink = '#fbf7ef';
    badTheme.theme.colors.light.background = '#ffffff';
    badTheme.theme.fontSizes.xs = 8;
    const contrast = auditContrast(badTheme);
    expect(contrast.issues.some((i) => i.code === 'a11y.contrast')).toBe(true);
    expect(contrast.issues.some((i) => i.code === 'a11y.fontSize')).toBe(true);

    const unlabeled = base();
    const home = unlabeled.pages[0].root.children.find((c) => c.id === 'home_content')!;
    home.children.push({ id: 'ghost_btn', type: 'Button', props: {}, children: [], events: {} });
    const r = auditAccessibility(unlabeled);
    expect(r.issues.some((i) => i.code === 'a11y.label' && i.nodeId === 'ghost_btn')).toBe(true);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب تم/فونت/زبان/برچسب سالم یا خطای درست می‌دهد', () => {
    const rtl = ['fa', 'ar'];
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      const mode = i % 2 === 0 ? 'light' : 'dark';
      ir.theme.mode = mode;
      if (i % 7 === 0) ir.theme.colors[mode].ink = ir.theme.colors[mode].background;
      if (i % 11 === 0) ir.theme.fontSizes.md = 8 + (i % 3);
      if (i % 5 === 0) {
        ir.i18n.strings[ir.i18n.defaultLocale][`k_${i}`] = i % 10 === 0 ? 'به عنوان یک هوش مصنوعی این متن را نوشتم.' : `متن فارسی طبیعی ${i}`;
      }
      let report = auditAccessibility(ir);
      expect(report.pagesChecked).toBe(5);
      if (i % 7 === 0) expect(report.issues.some((x) => x.code === 'a11y.contrast'), `seed=${i}`).toBe(true);
      if (i % 10 === 0 && i % 5 === 0) expect(report.issues.some((x) => x.code === 'a11y.aiTone'), `seed=${i}`).toBe(true);
      // زبان تازه با ترجمه‌ی خالی هشدار می‌دهد ولی کرش نمی‌کند
      if (i % 9 === 0) {
        const code = rtl[i % rtl.length] === 'fa' ? 'en' : 'ar';
        ir.i18n.locales.push({ code, name: code === 'en' ? 'English' : 'العربية', dir: code === 'en' ? 'ltr' : 'rtl' });
        ir.i18n.strings[code] = {};
        report = auditAccessibility(ir);
        expect(report.issues.some((x) => x.code === 'a11y.translationMissing')).toBe(true);
      }
      expect(typeof report.summary).toBe('string');
    }
  });
});
