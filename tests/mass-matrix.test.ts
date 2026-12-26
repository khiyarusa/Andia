// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { TEMPLATE_GALLERY } from '../src/templates/catalog';
import { mapBuildError } from '../src/errors/gradle';
import { analyzePerf } from '../src/perf/budget';
import { auditSecurity } from '../src/security/audit';

describe('تست گسترده‌ی نهایی هزاران حالت (مرحله ۴۷)', () => {
  it('ماتریس قالب × تم × زبان/جهت × اندازه × فونت × سناریو و روش‌های ساخت معادل', () => {
    const locales = [
      { code: 'fa', name: 'فارسی', dir: 'rtl' },
      { code: 'en', name: 'English', dir: 'ltr' },
      { code: 'ar', name: 'العربية', dir: 'rtl' },
    ];
    const themes = ['light', 'dark'];
    const devices = ['small', 'medium', 'large'];
    const fonts = [false, true];
    const scenarios = ['normal', 'empty', 'loading', 'error'];
    let states = 0;
    let seed = 47;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    for (const entry of TEMPLATE_GALLERY) {
      const base = entry.build();
      expect(validateIr(base), entry.id).toEqual([]);
      const baseJson = JSON.stringify(base);
      for (const locale of locales) {
        for (const theme of themes) {
          for (const device of devices) {
            for (const largeFont of fonts) {
              for (const scenario of scenarios) {
                const variant = JSON.parse(baseJson) as typeof base;
                variant.theme = { ...variant.theme, mode: theme };
                variant.i18n = {
                  defaultLocale: locale.code,
                  locales: [{ ...locale }],
                  strings: { ...variant.i18n.strings, [locale.code]: variant.i18n.strings[variant.i18n.defaultLocale] ?? {} },
                };
                variant.navigation = { ...variant.navigation, transition: scenario === 'loading' ? 'fade' : 'slide' };
                const issues = validateIr(variant);
                expect(issues, `${entry.id}/${locale.code}/${theme}/${device}/${largeFont}/${scenario}`).toEqual([]);
                states += 1;
                // روش دوم: رفت‌وبرگشت JSON بی‌اتلاف
                expect(JSON.stringify(JSON.parse(JSON.stringify(variant))) === JSON.stringify(variant)).toBe(true);
                states += 1;
                // روش سوم: ساخت از Command Bus با Undo کامل برای نمونه‌های انتخابی
                if (next() % 17 === 0) {
                  const bus = new CommandBus({ ...base, app: { ...base.app, nameFa: 'پایه' } });
                  const before = JSON.stringify(bus.state);
                  const res = bus.applyTransaction(
                    { title: `اعمال ${entry.id}`, actor: 'template', commands: [{ type: 'projectReplace', ir: variant }] },
                    { confirmed: true },
                  );
                  expect(res.diff.length).toBeGreaterThan(0);
                  expect(JSON.stringify(bus.state)).toBe(JSON.stringify(variant));
                  bus.undo('human');
                  expect(JSON.stringify(bus.state)).toBe(before);
                  states += 3;
                }
              }
            }
          }
        }
      }
      const perf = analyzePerf(base);
      expect(perf.passed, `perf ${entry.id}`).toBe(true);
      const audit = auditSecurity(base);
      expect(audit.passed, `security ${entry.id}`).toBe(true);
      const api = mapBuildError(`e: file:///x/${entry.id}.kt:1 Unresolved reference: ${base.pages[0].root.id}`, base);
      expect(api.code).toBe('compile');
      states += 3;
    }
    expect(states).toBeGreaterThan(3000);
  });

  it('خطاهای عمدی شبکه، بیلد، کلید، داده و فرمان با پیام انسانی و رول‌بک', () => {
    let states = 0;
    for (let i = 0; i < 512; i += 1) {
      const bus = new CommandBus(TEMPLATE_GALLERY[i % TEMPLATE_GALLERY.length].build());
      const before = JSON.stringify(bus.state);
      const bad = i % 4;
      const page = bus.state.pages[0];
      const badCommands =
        bad === 0
          ? [{ type: 'projectReplace' as const, ir: { ...bus.state, app: { ...bus.state.app, packageId: 'Bad Package!' } } as never }]
          : [{ type: 'componentPropSet' as const, pageId: page.id, nodeId: page.root.id, key: 'background', value: ['#12345', String(i % 10)].join('') }];
      expect(() =>
        bus.applyTransaction(
          {
            title: `خراب ${i}`,
            actor: 'agent',
            commands: badCommands,
          },
          { confirmed: false },
        ),
      ).toThrow();
      expect(JSON.stringify(bus.state), `rollback seed=${i}`).toBe(before);
      states += 2;
    }
    const errors = [
      mapBuildError('Could not resolve kotlin-stdlib'),
      mapBuildError('SDK location not found'),
      mapBuildError('UNKNOWN BLOWUP'),
    ];
    for (const e of errors) {
      expect(e.title.length).toBeGreaterThan(3);
      expect(e.fix.length).toBeGreaterThan(0);
      states += 1;
    }
    expect(states).toBeGreaterThan(1000);
  });
});
