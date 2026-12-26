// تم، توکن طراحی، فونت و دارایی (مرحله ۱۵)
import type { Asset, ProjectIr, Theme } from '../ir/types';
import { contrast } from '../ir/validate';

export interface ThemePreset {
  id: string;
  name: string;
  hint: string;
  seed: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'home', name: 'خانه‌ی گرم', hint: 'سبز آرام و کرم روشن؛ تم اصلی فروشگاه', seed: '#17654f' },
  { id: 'ocean', name: 'دریای آرام', hint: 'آبی آرام برای اپ‌های کاری و مالی', seed: '#1f5f8b' },
  { id: 'sunset', name: 'غروب', hint: 'نارنجی گرم برای فروشگاه و غذا', seed: '#a84e1c' },
  { id: 'rose', name: 'گل‌سرخ', hint: 'صورتی ملایم برای سلامت و زیبایی', seed: '#9c3558' },
  { id: 'violet', name: 'بنفش شب', hint: 'بنفش پررنگ برای آموزش و ابزار', seed: '#5b3fa8' },
  { id: 'teal', name: 'فیروزه', hint: 'فیروزه‌ای تازه برای سفر و رزرو', seed: '#0e6f74' },
];

export const FONT_STACKS = [
  { id: 'Vazirmatn', label: 'وزیرمتن', note: 'فارسی خوانا و همراه ابزار' },
  { id: 'Sahel', label: 'ساحل', note: 'ساده و سبک برای متن‌های بلند' },
  { id: 'Shabnam', label: 'شبنم', note: 'نرم و صمیمی برای اپ‌های روزمره' },
  { id: 'Estedad', label: 'استعداد', note: 'تیترهای پررنگ و مدرن' },
];

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

export function darken(hex: string, amount: number): string {
  return mixHex(hex, '#000000', amount);
}

export function lighten(hex: string, amount: number): string {
  return mixHex(hex, '#ffffff', amount);
}

/** نزدیک‌ترین رنگ به seed که کنتراست کافی با زمینه دارد (برای دسترس‌پذیری). */
export function readableOn(seed: string, background: string, mode: 'light' | 'dark'): string {
  let color = seed;
  for (let i = 0; i < 40; i += 1) {
    const ratio = contrast(color, background) ?? 0;
    if (ratio >= 4.6) return color;
    color = mode === 'light' ? darken(color, 0.06) : lighten(color, 0.06);
  }
  return mode === 'light' ? '#1f2a25' : '#f4eee3';
}

export function bestOnColor(bg: string): string {
  const light = '#fffaf0';
  const dark = '#08231b';
  const l = contrast(light, bg) ?? 0;
  const d = contrast(dark, bg) ?? 0;
  if (l >= d && l >= 4.5) return light;
  if (d >= 4.5) return dark;
  const pureLight = contrast('#ffffff', bg) ?? 0;
  const pureDark = contrast('#000000', bg) ?? 0;
  return pureLight >= pureDark ? '#ffffff' : '#000000';
}

/** ساخت توکن‌های کامل روشن/تاریک از یک رنگ اصلی، با تضمین کنتراست. */
export function colorsFromPrimary(seed: string): Theme['colors'] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(seed) ? seed : '#17654f';
  const lightBg = '#fbf7ef';
  const lightSurface = '#ffffff';
  const darkBg = '#13201b';
  const darkSurface = '#1b2a25';
  const lightPrimary = readableOn(clean, lightSurface, 'light');
  const darkPrimary = readableOn(lighten(clean, 0.18), darkSurface, 'dark');
  return {
    light: {
      background: lightBg,
      surface: lightSurface,
      surfaceVariant: '#f4ecdd',
      primary: lightPrimary,
      onPrimary: bestOnColor(lightPrimary),
      primarySoft: mixHex(lightPrimary, '#ffffff', 0.84),
      ink: '#1f2a25',
      inkSoft: '#5f6c65',
      outline: '#e9dfcd',
      accent: '#e7a94f',
      accentSoft: '#f9e7c6',
      accentInk: '#6b4510',
      danger: '#a63d35',
      dangerSoft: '#f6ded9',
      success: '#2c7857',
      successSoft: '#dcefe5',
    },
    dark: {
      background: darkBg,
      surface: darkSurface,
      surfaceVariant: '#23352f',
      primary: darkPrimary,
      onPrimary: bestOnColor(darkPrimary),
      primarySoft: mixHex(darkPrimary, darkBg, 0.74),
      ink: '#f4eee3',
      inkSoft: '#b3bfb8',
      outline: '#2e433b',
      accent: '#eab866',
      accentSoft: '#3b3020',
      accentInk: '#f4cf8e',
      danger: '#f08a80',
      dangerSoft: '#3d2623',
      success: '#77d0ab',
      successSoft: '#1c3a30',
    },
  };
}

export function buildThemeFromPrimary(ir: ProjectIr, seed: string): Theme {
  return {
    ...ir.theme,
    colors: colorsFromPrimary(seed),
  };
}

export function themePreset(id: string): ThemePreset | undefined {
  return THEME_PRESETS.find((p) => p.id === id);
}

/** تبدیل تم به فرمان‌های اتمیک Command Bus (هر توکن یک فرمان). */
export function themePresetCommands(colors: Theme['colors']) {
  const cmds: { type: 'themeTokenSet'; token: string; value: string; mode: 'light' | 'dark' }[] = [];
  for (const mode of ['light', 'dark'] as const) {
    for (const [token, value] of Object.entries(colors[mode])) {
      cmds.push({ type: 'themeTokenSet', token, value, mode });
    }
  }
  return cmds;
}

export interface AssetPlan {
  id: string;
  action: 'keep' | 'resize' | 'compress' | 'reject';
  reason: string;
  maxDimension: number;
  targetBytes: number;
}

/** برنامه‌ی بهینه‌سازی دارایی: اندازه‌ی نمایش و حجم را بررسی می‌کند. */
export function planAssetOptimization(asset: Asset): AssetPlan {
  if (asset.kind === 'image') {
    const large = asset.width > 1024 || asset.height > 1024;
    const heavy = asset.sizeBytes > 350 * 1024;
    if (heavy || large) {
      return {
        id: asset.id,
        action: large ? 'resize' : 'compress',
        reason: large
          ? `ابعاد ${asset.width}×${asset.height} از ۱۰۲۴ بزرگ‌تر است؛ برای نمایش گوشی کوچک شود.`
          : 'حجم تصویر برای آپلود سنگین است؛ فشرده‌سازی هوشمند پیشنهاد می‌شود.',
        maxDimension: Math.min(1024, Math.max(asset.width, asset.height)),
        targetBytes: Math.min(asset.sizeBytes, 180 * 1024),
      };
    }
    return {
      id: asset.id,
      action: 'keep',
      reason: `اندازه و حجم مناسب است (${Math.round(asset.sizeBytes / 1024)} کیلوبایت).`,
      maxDimension: Math.max(asset.width, asset.height),
      targetBytes: asset.sizeBytes,
    };
  }
  if (asset.kind === 'font') {
    const heavy = asset.sizeBytes > 250 * 1024;
    return {
      id: asset.id,
      action: heavy ? 'compress' : 'keep',
      reason: heavy ? 'فونت سنگین است؛ زیرمجموعه‌سازی حروف فارسی پیشنهاد می‌شود.' : 'حجم فونت مناسب است.',
      maxDimension: 0,
      targetBytes: heavy ? 180 * 1024 : asset.sizeBytes,
    };
  }
  if (asset.sizeBytes > 3 * 1024 * 1024) {
    return { id: asset.id, action: 'reject', reason: 'فایل بیش از ۳ مگابایت است؛ فشرده‌اش کن.', maxDimension: 0, targetBytes: 1024 * 1024 };
  }
  return { id: asset.id, action: 'keep', reason: 'دارایی سبک است.', maxDimension: 0, targetBytes: asset.sizeBytes };
}

export function assetLibrarySummary(assets: Asset[]): { totalBytes: number; optimizable: number; plans: AssetPlan[] } {
  const plans = assets.map(planAssetOptimization);
  return {
    totalBytes: assets.reduce((sum, a) => sum + a.sizeBytes, 0),
    optimizable: plans.filter((p) => p.action !== 'keep').length,
    plans,
  };
}
