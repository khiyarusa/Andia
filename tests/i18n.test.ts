// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  EN_SAMPLE,
  LANGUAGES,
  auditAccessibility,
  fillLocaleStrings,
  fontScaleStyle,
  formatDateLocal,
  formatMoneyLocal,
  formatNumberLocal,
  languageDef,
  localeDir,
  missingTranslations,
  translate,
} from '../src/i18n/locales';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('چندزبانه، RTL و دسترس‌پذیری (مرحله ۲۵)', () => {
  it('ترجمه، جهت زبان، عدد و پول و تاریخ محلی', () => {
    expect(LANGUAGES.length).toBeGreaterThanOrEqual(4);
    expect(languageDef('fa')?.dir).toBe('rtl');
    expect(languageDef('en')?.dir).toBe('ltr');
    expect(localeDir(base())).toBe('rtl');
    expect(translate(base(), 'home.title')).toBe('چای و خوراکی‌های خانه');
    expect(translate(base(), 'missing.key')).toBe('missing.key');
    expect(formatNumberLocal(1234567, 'fa')).toBe('۱٬۲۳۴٬۵۶۷');
    expect(formatNumberLocal(1234.5, 'en')).toBe('1,234.5');
    expect(formatMoneyLocal(185000, 'fa')).toBe('۱۸۵٬۰۰۰ تومان');
    expect(formatMoneyLocal(185000, 'en')).toBe('185,000 Toman');
    expect(formatDateLocal('2026-12-26', 'fa')).toMatch(/[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/);
    expect(formatDateLocal('2026-12-26', 'en', 'gregorian')).toContain('2026');
    expect(formatDateLocal('1404-09-25', 'fa', 'gregorian')).toContain('۱۴۰۴');
    expect(formatDateLocal('bad')).toBe('bad');

    const ir = fillLocaleStrings(base(), 'en', 'English', 'ltr', EN_SAMPLE);
    expect(missingTranslations(ir)).toEqual([]);
    expect(localeDir(ir, 'en')).toBe('ltr');
    expect(translate(ir, 'home.eyebrow', 'en')).toBe('Fresh arrival');
    // کلید ترجمه‌نشده از پیش‌فرض می‌آید
    expect(translate(ir, 'home.popular', 'en')).toBe(translate(base(), 'home.popular'));
  });

  it('قرارداد: افزودن و حذف زبان از Command Bus با اعتبارسنجی و Undo', () => {
    const bus = new CommandBus(base());
    bus.applyTransaction({ title: 'افزودن انگلیسی', actor: 'human', commands: [{ type: 'localeSet', code: 'en', name: 'English', dir: 'ltr' }] }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.i18n.locales.some((l) => l.code === 'en' && l.dir === 'ltr')).toBe(true);
    expect(Object.keys(bus.state.i18n.strings.en).length).toBeGreaterThan(10);
    bus.applyTransaction({ title: 'ترجمه', actor: 'human', commands: [{ type: 'textSet', key: 'home.eyebrow', value: 'Fresh arrival', locale: 'en' }] }, { confirmed: true });
    expect(bus.state.i18n.strings.en['home.eyebrow']).toBe('Fresh arrival');
    expect(validateIr(bus.state)).toEqual([]);
    expect(() => bus.applyTransaction({ title: 'بد', actor: 'human', commands: [{ type: 'localeSet', code: 'EN!', name: 'x', dir: 'ltr' }] }, { confirmed: true })).toThrow();
    expect(() => bus.applyTransaction({ title: 'بد', actor: 'human', commands: [{ type: 'localeSet', code: 'ar', name: 'ع', dir: 'up' as any }] }, { confirmed: true })).toThrow();
    expect(() => bus.applyTransaction({ title: 'حذف پیش‌فرض', actor: 'human', commands: [{ type: 'localeRemove', code: 'fa' }] }, { confirmed: true })).toThrow();
    expect(() => bus.applyTransaction({ title: 'حذف نیست', actor: 'human', commands: [{ type: 'localeRemove', code: 'de' }] }, { confirmed: true })).toThrow();
    bus.applyTransaction({ title: 'حذف انگلیسی', actor: 'human', commands: [{ type: 'localeRemove', code: 'en' }] }, { confirmed: true });
    expect(bus.state.i18n.locales.some((l) => l.code === 'en')).toBe(false);
    expect(bus.state.i18n.strings.en).toBeUndefined();
    bus.undo('human');
    expect(bus.state.i18n.locales.some((l) => l.code === 'en')).toBe(true);
  });

  it('ممیزی دسترس‌پذیری: کنتراست، برچسب، لمس و ترجمه‌ی جاافتاده', () => {
    const clean = base();
    expect(auditAccessibility(clean)).toEqual([]);
    const bad = base();
    bad.theme.colors.light.ink = '#f8f8f8'; // کنتراست کم روی زمینه‌ی روشن
    bad.i18n.locales.push({ code: 'en', name: 'English', dir: 'ltr' });
    bad.i18n.strings.en = {};
    const home = bad.pages[0].root;
    const findButton = (n: any): any => n.type === 'Button' ? n : (n.children ?? []).map(findButton).find(Boolean);
    const btn = findButton(home);
    delete btn.props.labelKey;
    btn.props.touchTarget = 30;
    const codes = auditAccessibility(bad).map((i) => i.code);
    expect(codes).toContain('a11y.contrast');
    expect(codes).toContain('a11y.translation');
    expect(codes).toContain('a11y.label');
    expect(codes).toContain('a11y.touch');
    const scale = fontScaleStyle(1.5);
    expect(Number.parseInt(scale.fontSize, 10)).toBeGreaterThan(15);
    expect(fontScaleStyle(100).fontSize).toBe('30px');
    expect(fontScaleStyle(0).fontSize).toBe('13px');
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب زبان/عدد/تاریخ', () => {
    const locales = ['fa', 'en', 'ar', 'tr'];
    for (let i = 0; i < 512; i += 1) {
      const loc = locales[i % locales.length];
      const n = (i - 100) * 12345.67;
      expect(formatNumberLocal(n, loc).length).toBeGreaterThan(0);
      expect(formatMoneyLocal(Math.abs(n), loc).length).toBeGreaterThan(3);
      const date = `${2000 + (i % 30)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`;
      expect(formatDateLocal(date, loc).length).toBeGreaterThan(5);
      const bt = new CommandBus(base());
      const dir = i % 2 === 0 ? 'ltr' : 'rtl';
      // کد باید دو حرف کوچک باشد
      bt.applyTransaction({ title: 'زبان', actor: 'human', commands: [{ type: 'localeSet', code: 'en', name: 'English', dir }] }, { confirmed: true });
      expect(validateIr(bt.state)).toEqual([]);
      expect(localeDir(bt.state, 'en')).toBe(dir);
    }
  });
});
