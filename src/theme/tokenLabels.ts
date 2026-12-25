export const COLOR_VAR_OPTIONS = [
  'ink',
  'inkSoft',
  'primary',
  'onPrimary',
  'primarySoft',
  'accent',
  'accentSoft',
  'accentInk',
  'success',
  'successSoft',
  'danger',
  'dangerSoft',
  'surface',
  'surfaceVariant',
  'background',
  'outline',
  'transparent',
];

export const FONT_SIZE_LABELS: Record<string, string> = {
  xs: 'خیلی کوچک',
  sm: 'کوچک',
  md: 'معمولی',
  lg: 'بزرگ',
  xl: 'خیلی بزرگ',
  xxl: 'تیتر',
};

export const FONT_WEIGHT_LABELS: Record<string, string> = {
  regular: 'معمولی',
  medium: 'نیمه‌ضخیم',
  semibold: 'ضخیم ملایم',
  bold: 'ضخیم',
};

export const SPACING_LABELS: Record<string, string> = {
  none: 'بدون فاصله',
  xs: 'خیلی کم',
  sm: 'کم',
  md: 'متوسط',
  lg: 'زیاد',
  xl: 'خیلی زیاد',
};

export const RADIUS_LABELS: Record<string, string> = {
  none: 'تیز',
  sm: 'کم',
  md: 'متوسط',
  lg: 'زیاد',
  xl: 'خیلی زیاد',
  full: 'کپسولی',
};

export function tokenColorHex(token: string, colors: Record<string, string>): string | undefined {
  if (token === 'transparent') return undefined;
  return colors[token];
}
