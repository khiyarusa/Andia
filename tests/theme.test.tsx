// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  FONT_STACKS,
  THEME_PRESETS,
  assetLibrarySummary,
  bestOnColor,
  buildThemeFromPrimary,
  colorsFromPrimary,
  mixHex,
  planAssetOptimization,
  readableOn,
  themePresetCommands,
} from '../src/theme/presets';
import type { Asset, ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('تم، توکن و دارایی (مرحله ۱۵)', () => {
  it('قرارداد: همه‌ی تم‌های آماده کنتراست و اعتبارسنجی را رد می‌کنند و با Command Bus اعمال می‌شوند', () => {
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(FONT_STACKS.length).toBeGreaterThanOrEqual(4);
    for (const preset of THEME_PRESETS) {
      const ir = base();
      const bus = new CommandBus(ir);
      const colors = colorsFromPrimary(preset.seed);
      bus.applyTransaction(
        { title: `تم ${preset.name}`, actor: 'human', commands: themePresetCommands(colors) },
        { confirmed: true },
      );
      expect(validateIr(bus.state)).toEqual([]);
      expect(bus.state.theme.colors.light.primary).toBe(colors.light.primary);
      bus.undo('human');
      expect(bus.state.theme.colors.light.primary).toBe(ir.theme.colors.light.primary);
    }
    expect(validateIr(base())).toEqual([]);
  });

  it('رنگ اصلی خوانا و روی‌رنگ درست انتخاب می‌شود', () => {
    expect(readableOn('#ffff00', '#ffffff', 'light')).not.toBe('#ffff00');
    expect(bestOnColor('#000000')).toBe('#fffaf0');
    expect(bestOnColor('#ffffff')).toBe('#08231b');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    const theme = buildThemeFromPrimary(base(), '#00aaff');
    expect(theme.colors.light.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(theme.spacing).toEqual(base().theme.spacing);
  });

  it('قرارداد: تغییر فونت از Command Bus و رد نام نامعتبر', () => {
    const bus = new CommandBus(base());
    bus.applyTransaction(
      { title: 'فونت شبنم', actor: 'human', commands: [{ type: 'themeFontSet', fontFamily: 'Shabnam' }] },
      { confirmed: true },
    );
    expect(bus.state.theme.fontFamily).toBe('Shabnam');
    expect(validateIr(bus.state)).toEqual([]);
    expect(() =>
      bus.applyTransaction(
        { title: 'فونت بد', actor: 'human', commands: [{ type: 'themeFontSet', fontFamily: '<script>' }] },
        { confirmed: true },
      ),
    ).toThrow();
  });

  it('بهینه‌سازی دارایی: سنگین تغییر اندازه/فشرده، سبک مناسب، بزرگ رد', () => {
    const mk = (a: Partial<Asset>): Asset => ({
      id: 'a', name: 'x', kind: 'image', path: 'assets/x.png', width: 256, height: 256, sizeBytes: 20000,
      sha256: '0'.repeat(64), ...a,
    });
    expect(planAssetOptimization(mk({})).action).toBe('keep');
    expect(planAssetOptimization(mk({ width: 2048, height: 1024 })).action).toBe('resize');
    expect(planAssetOptimization(mk({ sizeBytes: 500 * 1024 })).action).toBe('compress');
    expect(planAssetOptimization(mk({ kind: 'font', sizeBytes: 400 * 1024 })).action).toBe('compress');
    expect(planAssetOptimization(mk({ kind: 'video', sizeBytes: 4 * 1024 * 1024 })).action).toBe('reject');
    const summary = assetLibrarySummary(base().assets);
    expect(summary.plans.length).toBe(base().assets.length);
    expect(summary.totalBytes).toBeGreaterThan(0);
  });

  it('ویژگی‌محور: ۵۱۲ رنگ اصلی تصادفی تم معتبر می‌سازد', () => {
    for (let i = 0; i < 512; i += 1) {
      const r = (i * 37) % 256;
      const g = (i * 73) % 256;
      const b = (i * 113) % 256;
      const seed = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      const colors = colorsFromPrimary(seed);
      const ir = { ...base(), theme: { ...base().theme, colors } };
      expect(validateIr(ir)).toEqual([]);
    }
  });
});
