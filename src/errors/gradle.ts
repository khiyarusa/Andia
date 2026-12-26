// نگاشت خطای Gradle/Kotlin/Compose به زبان ساده و جزء/صفحه‌ی مقصر (مرحله ۴۴)
import type { Node, ProjectIr } from '../ir/types';

export interface FriendlyBuildError {
  code: string;
  title: string;
  simple: string;
  fix: string[];
  pageId: string | null;
  nodeId: string | null;
  culprit: string;
  rawDetails: string;
}

const SECRET_LINE = /(token|secret|password|api[_-]?key|authorization|ghp_|sk-|-----BEGIN)/i;

export function sanitizeBuildRaw(raw: string, secrets: string[] = []): string {
  let out = raw
    .split('\n')
    .filter((line) => !SECRET_LINE.test(line))
    .join('\n');
  for (const s of secrets) {
    if (s) out = out.split(s).join('•••');
  }
  return out.slice(0, 4000);
}

function walk(node: Node, pageId: string, out: { pageId: string; node: Node }[]): void {
  out.push({ pageId, node });
  for (const c of node.children) walk(c, pageId, out);
}

function findCulprit(raw: string, ir: ProjectIr): { pageId: string | null; nodeId: string | null; label: string } {
  const all: { pageId: string; node: Node }[] = [];
  for (const page of ir.pages) walk(page.root, page.id, all);
  for (const { pageId, node } of all) {
    if (raw.includes(node.id)) {
      return { pageId, nodeId: node.id, label: `${node.type} «${node.id}» در صفحه‌ی ${pageId}` };
    }
  }
  if (/Screens\.kt/i.test(raw)) {
    const page = ir.pages[0];
    return { pageId: page?.id ?? null, nodeId: page?.root.id ?? null, label: `صفحه‌های برنامه${page ? ` (${page.title})` : ''}` };
  }
  if (/Custom|\.kt:\d+/i.test(raw)) {
    const file = ir.custom?.files[0];
    return { pageId: null, nodeId: null, label: file ? `کد سفارشی ${file.fileName}` : 'کد سفارشی Kotlin/Compose' };
  }
  return { pageId: null, nodeId: null, label: 'یکی از صفحه‌ها یا تنظیمات برنامه' };
}

export function mapBuildError(raw: string, ir?: ProjectIr): FriendlyBuildError {
  const lower = raw.toLowerCase();
  let code = 'unknown';
  let title = 'ساخت اپ کامل نشد';
  let simple = 'Gradle با خطا متوقف شد. متن خام فقط در بخش جزئیات حرفه‌ای است؛ بعد از رفع مشکل دوباره بساز.';
  let fix = ['دوباره تلاش کن', 'اگر تکرار شد متن جزئیات را برای برنامه‌نویس بفرست'];
  if (lower.includes('sdk location not found') || lower.includes('android_home') || lower.includes('sdk.dir')) {
    code = 'sdkMissing';
    title = 'Android SDK پیدا نشد';
    simple = 'مسیر SDK تنظیم نیست. با Doctor مسیر یا دانلودشان را درست کن.';
    fix = ['بخش خروجی › Doctor را بزن', 'مسیر SDK را بررسی کن'];
  } else if (lower.includes('could not resolve') || lower.includes('network is unreachable') || lower.includes('timeout')) {
    code = 'network';
    title = 'اتصال برای دانلود کتابخانه قطع است';
    simple = 'کتابخانه‌ها دانلود نشدند؛ کش قبلی سالم می‌ماند.';
    fix = ['اتصال یا آینه را بررسی کن', 'دوباره بساز'];
  } else if (lower.includes('unsupported class file') || lower.includes('requires gradle') || lower.includes('minimum supported gradle')) {
    code = 'toolchain';
    title = 'نسخه‌ی JDK/Gradle ناهمخوان است';
    simple = 'JDK 17 و Gradle 9.8.1 قفل‌شده‌ی پروژه را از Doctor استفاده کن.';
    fix = ['Doctor را اجرا کن', 'نسخه‌ی ابزار را عوض نکن'];
  } else if (lower.includes('unresolved reference') || lower.includes('compilation error') || lower.includes(' e: file:')) {
    code = 'compile';
    title = 'کد برنامه کامپایل نشد';
    simple = 'یک صفحه یا جزء کد نامعتبر دارد؛ روی بوم همان جزء را بررسی کن.';
    fix = ['جزء مقصر را روی بوم باز کن', 'مقدار یا کد سفارشی را اصلاح کن'];
  } else if (lower.includes('aapt') || lower.includes('manifest merger') || lower.includes('resource') || lower.includes('androidmanifest.xml')) {
    code = 'resource';
    title = 'منابع یا مانیفست مشکل دارد';
    simple = 'منابع برنامه یا مانیفست درست ساخته نشد.';
    fix = ['کد خروجی را دوباره بساز', 'مجوز و نام بسته را بررسی کن'];
  } else if (lower.includes('permission denied') || lower.includes('read-only file system')) {
    code = 'fs';
    title = 'دسترسی نوشتن به فایل نبود';
    simple = 'پوشه‌ی پروژه یا کش قابل نوشتن نیست.';
    fix = ['مسیر پروژه را بررسی کن', 'فضای دیسک را چک کن'];
  } else if (lower.includes('outofmemory') || lower.includes('heap space')) {
    code = 'memory';
    title = 'حافظه‌ی بیلد کم آمد';
    simple = 'Gradle حافظه‌ی کافی نداشت؛ سقف حافظه‌ی بیلد را زیاد کن.';
    fix = ['پنجره‌های سنگین را ببند', 'بیلد را با حافظه‌ی بیشتر تکرار کن'];
  } else if (lower.includes('signing') || lower.includes('keystore') || lower.includes('jarsigner')) {
    code = 'signing';
    title = 'امضای ریلیز مشکل دارد';
    simple = 'رمز یا مسیر کی‌استور درست نیست؛ رمز هرگز در لاگ نمی‌آید.';
    fix = ['مسیر کی‌استور را بررسی کن', 'رمز و نام مستعار را دوباره وارد کن'];
  }
  const culprit = ir ? findCulprit(raw, ir) : { pageId: null, nodeId: null, label: '—' };
  return {
    code,
    title,
    simple,
    fix,
    pageId: culprit.pageId,
    nodeId: culprit.nodeId,
    culprit: culprit.label,
    rawDetails: sanitizeBuildRaw(raw),
  };
}

export function errorCatalog(): { code: string; title: string; sample: string }[] {
  return [
    { code: 'sdkMissing', title: 'Android SDK پیدا نشد', sample: 'SDK location not found' },
    { code: 'network', title: 'اتصال برای دانلود کتابخانه قطع است', sample: 'Could not resolve dependency' },
    { code: 'toolchain', title: 'نسخه‌ی JDK/Gradle ناهمخوان است', sample: 'Unsupported class file major version' },
    { code: 'compile', title: 'کد برنامه کامپایل نشد', sample: 'Unresolved reference' },
    { code: 'resource', title: 'منابع یا مانیفست مشکل دارد', sample: 'AAPT2 error' },
    { code: 'fs', title: 'دسترسی نوشتن به فایل نبود', sample: 'Permission denied' },
    { code: 'memory', title: 'حافظه‌ی بیلد کم آمد', sample: 'OutOfMemoryError heap space' },
    { code: 'signing', title: 'امضای ریلیز مشکل دارد', sample: 'keystore signing failed' },
    { code: 'unknown', title: 'ساخت اپ کامل نشد', sample: 'Something weird happened' },
  ];
}
