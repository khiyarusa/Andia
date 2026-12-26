// فرار محدود Kotlin/Compose و جزء سفارشی (مرحله ۳۱)
import type { CustomComponent, CustomFile, ProjectIr } from '../ir/types';

export interface CustomCapabilitySpec {
  kind: string;
  label: string;
  permissions: string[];
  note: string;
}

/** مجوزهای مجاز کد سفارشی فقط همان مجوزهای کمینه‌ی کاتالوگ قابلیت‌های نیتیو است. */
export const CUSTOM_CAPABILITIES: CustomCapabilitySpec[] = [
  { kind: 'none', label: 'بدون قابلیت خاص', permissions: [], note: 'فقط رابط Compose؛ هیچ مجوز یا دسترسی اضافه‌ای ندارد.' },
  { kind: 'camera', label: 'دوربین', permissions: ['android.permission.CAMERA'], note: 'فقط برای گرفتن عکس؛ جایگزین: انتخاب از گالری.' },
  { kind: 'gallery', label: 'گالری', permissions: ['android.permission.READ_MEDIA_IMAGES'], note: 'فقط خواندن عکس انتخاب‌شده.' },
  { kind: 'location', label: 'موقعیت', permissions: ['android.permission.ACCESS_FINE_LOCATION'], note: 'فقط وقتی کاربر خودش بخواهد.' },
  { kind: 'notifications', label: 'اعلان', permissions: ['android.permission.POST_NOTIFICATIONS'], note: 'فقط برای یادآوری.' },
  { kind: 'file', label: 'فایل', permissions: [], note: 'فقط فایل انتخاب‌شده‌ی کاربر.' },
  { kind: 'share', label: 'اشتراک', permissions: [], note: 'بدون مجوز اضافه.' },
  { kind: 'sensor', label: 'حسگر', permissions: [], note: 'بدون مجوز اضافه.' },
  { kind: 'payment', label: 'پرداخت', permissions: [], note: 'بدون مجوز اندروید؛ درگاه در گاوصندوق است.' },
];

export function customCapability(kind: string): CustomCapabilitySpec | undefined {
  return CUSTOM_CAPABILITIES.find((c) => c.kind === kind);
}

export function minimalPermissions(kind: string): string[] {
  return [...(customCapability(kind)?.permissions ?? [])];
}

const FORBIDDEN_CODE: [RegExp, string][] = [
  [/android\.webkit|\bWebView\b|loadUrl\s*\(/, 'WebView در خروجی Andia مجاز نیست؛ رابط را با Compose بساز.'],
  [/\bDexClassLoader\b|\bPathClassLoader\b|\bInMemoryDexClassLoader\b/, 'بارگذاری کد پویا و مفسر در خروجی مجاز نیست.'],
  [/Runtime\.getRuntime\s*\(\s*\)\s*\.exec|ProcessBuilder/, 'اجرای دستور سیستم از داخل اپ مجاز نیست.'],
  [/System\.exit\s*\(|android\.os\.Process\.killProcess/, 'بستن اجباری فرایند مجاز نیست.'],
  [/^\s*package\s+/m, 'خط package را ننویس؛ Andia خودش بسته‌ی درست را اضافه می‌کند.'],
];

export interface CustomCodeCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** اعتبارسنجی کد سفارشی قبل از فرمان و بیلد با پیام انسانی و نه خطای خام Kotlin. */
export function validateKotlinBody(code: string, fileName: string): CustomCodeCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!/^[A-Za-z][A-Za-z0-9_]*\.kt$/.test(fileName)) {
    errors.push('نام فایل باید انگلیسی، با حرف شروع شود و به .kt ختم شود.');
  }
  if (!code.trim()) errors.push('بدنه‌ی کد خالی است.');
  if (code.length > 120_000) errors.push('حجم کد سفارشی از ۱۲۰ هزار کاراکتر بیشتر است.');
  for (const [re, message] of FORBIDDEN_CODE) {
    if (re.test(code)) errors.push(message);
  }
  // توازن پرانتز، آکولاد و گیومه با در نظر گرفتن رشته‌ها و کامنت‌ها
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const next = code[i + 1];
    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') braces += 1;
    if (ch === '}') braces -= 1;
    if (ch === '(') parens += 1;
    if (ch === ')') parens -= 1;
    if (ch === '[') brackets += 1;
    if (ch === ']') brackets -= 1;
    if (braces < 0 || parens < 0 || brackets < 0) {
      errors.push('تعداد آکولاد یا پرانتز بسته بیشتر از باز است.');
      break;
    }
  }
  if (inString) errors.push('گیومه‌ی رشته بسته نشده است.');
  if (inBlockComment) errors.push('کامنت چندخطی بسته نشده است.');
  if (braces !== 0) errors.push('تعداد آکولادهای باز و بسته برابر نیست.');
  if (parens !== 0) errors.push('تعداد پرانتزهای باز و بسته برابر نیست.');
  if (brackets !== 0) errors.push('تعداد قلاب‌های باز و بسته برابر نیست.');
  if (!/@Composable\s+fun\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(code) && !/\bfun\s+[A-Za-z_]/.test(code)) {
    warnings.push('هیچ تابع Kotlin در کد پیدا نشد؛ اگر فقط داده است اشکالی ندارد.');
  }
  return { ok: errors.length === 0, errors, warnings };
}

export function validateCustomFile(file: CustomFile): string[] {
  const errors = validateKotlinBody(file.code, file.fileName).errors;
  if (!file.id.trim()) errors.push('شناسه‌ی فایل سفارشی خالی است.');
  const cap = customCapability(file.capability);
  if (!cap) {
    errors.push(`قابلیت «${file.capability}» برای کد سفارشی شناخته نشد.`);
  } else {
    const expected = [...cap.permissions].sort().join(',');
    const actual = [...file.permissions].sort().join(',');
    if (expected !== actual) {
      errors.push('مجوزهای کد سفارشی باید دقیقاً مجوزهای کمینه‌ی همان قابلیت باشند؛ نه بیشتر، نه کمتر.');
    }
  }
  if (!file.description.trim()) errors.push('توضیح انسانی کد سفارشی خالی است.');
  return errors;
}

export function validateCustomComponent(component: CustomComponent, ir: ProjectIr): string[] {
  const errors: string[] = [];
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(component.composable)) {
    errors.push('نام تابع Compose جزء سفارشی باید انگلیسی و معتبر باشد.');
  }
  if (!component.name.trim()) errors.push('نام جزء سفارشی خالی است.');
  const file = ir.custom?.files.find((f) => f.id === component.fileId);
  if (!file) errors.push('فایل کد جزء سفارشی پیدا نشد.');
  else if (!new RegExp(`fun\\s+${component.composable}\\s*\\(`).test(file.code)) {
    errors.push(`تابع «${component.composable}» در فایل کد پیدا نشد.`);
  }
  if (component.stateKey) {
    const exists =
      ir.logic.appState.some((s) => s.name === component.stateKey) ||
      ir.pages.some((p) => p.state.some((s) => s.name === component.stateKey));
    if (!exists) errors.push(`استیت «${component.stateKey}» برای اتصال جزء سفارشی پیدا نشد.`);
  }
  if (component.tableId && !ir.data.tables.some((t) => t.id === component.tableId)) {
    errors.push(`جدول «${component.tableId}» برای اتصال جزء سفارشی پیدا نشد.`);
  }
  return errors;
}

export function buildCustomFile(
  name: string,
  capability: string,
  code: string,
  description: string,
  existingCount: number,
): CustomFile {
  const safeName = name.trim().replace(/\.kt$/i, '');
  const fileName = `${/^[A-Za-z][A-Za-z0-9_]*$/.test(safeName) ? safeName : `Custom${existingCount + 1}`}.kt`;
  return {
    id: `custom_${existingCount + 1}`,
    fileName,
    code: code.trim(),
    capability,
    permissions: minimalPermissions(capability),
    description: description.trim() || 'جزء سفارشی Compose',
  };
}

export function customContract(ir: ProjectIr): { files: number; components: number; permissions: string[]; lines: string[] } {
  const files = ir.custom?.files ?? [];
  const components = ir.custom?.components ?? [];
  const permissions = Array.from(new Set(files.flatMap((f) => f.permissions)));
  const lines = files.map(
    (f) => `${f.fileName}: ${customCapability(f.capability)?.label ?? f.capability} — ${
      f.permissions.length ? f.permissions.join('، ') : 'بدون مجوز اضافه'
    }`,
  );
  return { files: files.length, components: components.length, permissions, lines };
}
