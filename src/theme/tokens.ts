export type ThemeMode = 'light' | 'dark';

/** توکن‌های رابط ابزار. همان مقادیر در CSS با متغیرهای --* استفاده می‌شوند. */
export const uiTokens: Record<ThemeMode, Record<string, string>> = {
  light: {
    'bg': '#f4efe4',
    'bg-2': '#ede6d8',
    'canvas': '#f8f4ec',
    'canvas-edge': '#efe8da',
    'surface': '#fffdf8',
    'surface-2': '#f3ecdf',
    'surface-3': '#eae1d1',
    'ink': '#1d2a25',
    'ink-soft': '#5b6862',
    'ink-faint': '#5e6a64',
    'line': '#e3d9c7',
    'line-strong': '#cfc2ac',
    'primary': '#166552',
    'primary-strong': '#0f4e3f',
    'primary-soft': '#dcece5',
    'on-primary': '#fdf9ef',
    'accent': '#e3a148',
    'accent-soft': '#f7e3bf',
    'accent-ink': '#6b4510',
    'danger': '#a63d35',
    'danger-soft': '#f6ded9',
    'success': '#2c7857',
    'success-soft': '#dcefe5',
    'dot': '#ddd3c0',
    'phone-bezel': '#1a221f',
    'shadow-1': '0 1px 2px rgba(35, 45, 40, 0.06), 0 4px 14px rgba(35, 45, 40, 0.06)',
    'shadow-2': '0 22px 60px rgba(27, 38, 33, 0.22), 0 4px 14px rgba(27, 38, 33, 0.12)',
  },
  dark: {
    'bg': '#121917',
    'bg-2': '#0e1412',
    'canvas': '#17211e',
    'canvas-edge': '#141c1a',
    'surface': '#1c2824',
    'surface-2': '#24332e',
    'surface-3': '#2c3d37',
    'ink': '#f2ecdf',
    'ink-soft': '#b3c1ba',
    'ink-faint': '#93a29b',
    'line': '#2e4039',
    'line-strong': '#42584f',
    'primary': '#5cc7a6',
    'primary-strong': '#7ed6bb',
    'primary-soft': '#1f3d34',
    'on-primary': '#0b2a22',
    'accent': '#eab866',
    'accent-soft': '#3b3020',
    'accent-ink': '#f4cf8e',
    'danger': '#f08a80',
    'danger-soft': '#3d2623',
    'success': '#77d0ab',
    'success-soft': '#1c3a30',
    'dot': '#263530',
    'phone-bezel': '#0b120f',
    'shadow-1': '0 1px 2px rgba(0, 0, 0, 0.3), 0 4px 14px rgba(0, 0, 0, 0.22)',
    'shadow-2': '0 26px 70px rgba(0, 0, 0, 0.5), 0 4px 16px rgba(0, 0, 0, 0.35)',
  },
};

/** پالت پیش‌نمایش اپ (بعداً از توکن‌های IR همین متغیرها پر می‌شوند). */
export const previewTokens: Record<ThemeMode, Record<string, string>> = {
  light: {
    'pv-bg': '#fbf7ef',
    'pv-surface': '#ffffff',
    'pv-surface-2': '#f4ecdd',
    'pv-ink': '#1f2a25',
    'pv-soft': '#5f6c65',
    'pv-line': '#e9dfcd',
    'pv-primary': '#17654f',
    'pv-primary-strong': '#0f4c3c',
    'pv-on-primary': '#fffaf0',
    'pv-accent': '#e7a94f',
    'pv-accent-soft': '#f9e7c6',
    'pv-accent-ink': '#6b4510',
    'pv-danger': '#a63d35',
    'pv-success': '#2c7857',
  },
  dark: {
    'pv-bg': '#13201b',
    'pv-surface': '#1b2a25',
    'pv-surface-2': '#23352f',
    'pv-ink': '#f4eee3',
    'pv-soft': '#b3bfb8',
    'pv-line': '#2e433b',
    'pv-primary': '#5cc7a6',
    'pv-primary-strong': '#3aa98a',
    'pv-on-primary': '#08231b',
    'pv-accent': '#eab866',
    'pv-accent-soft': '#3b3020',
    'pv-accent-ink': '#f4cf8e',
    'pv-danger': '#f08a80',
    'pv-success': '#77d0ab',
  },
};

export function cssVars(tokens: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    out[`--${key}`] = value;
  }
  return out;
}
