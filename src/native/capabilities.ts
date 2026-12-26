// قابلیت‌های نیتیو و مجوز کمینه (مرحله ۲۰ تا ۲۴)
import type { NativeCapability, ProjectIr } from '../ir/types';

export interface CapabilityDef {
  kind: string;
  label: string;
  permissions: string[];
  reason: string;
  humanPermissions: string;
  fallback: string;
  stage: string;
}

export const CAPABILITY_CATALOG: CapabilityDef[] = [
  { kind: 'camera', label: 'دوربین', permissions: ['android.permission.CAMERA'], reason: 'برای گرفتن عکس محصول یا پروفایل', humanPermissions: 'دسترسی به دوربین گوشی', fallback: 'انتخاب از گالری', stage: '۲۱' },
  { kind: 'gallery', label: 'گالری', permissions: ['android.permission.READ_MEDIA_IMAGES'], reason: 'برای انتخاب عکس از گالری', humanPermissions: 'خواندن عکس‌های انتخاب‌شده‌ی گالری', fallback: 'جای‌نگهدار تصویر', stage: '۲۱' },
  { kind: 'file', label: 'فایل', permissions: [], reason: 'برای انتخاب و اشتراک فایل و متن', humanPermissions: 'فقط فایل انتخاب‌شده', fallback: 'ورود دستی متن', stage: '۲۱' },
  { kind: 'share', label: 'اشتراک‌گذاری', permissions: [], reason: 'برای فرستادن کالا یا متن به برنامه‌های دیگر', humanPermissions: 'بدون مجوز اضافه', fallback: 'کپی متن', stage: '۲۱' },
  { kind: 'location', label: 'موقعیت', permissions: ['android.permission.ACCESS_FINE_LOCATION'], reason: 'برای نمایش آدرس و فاصله تا فروشگاه', humanPermissions: 'موقعیت دقیق فقط وقتی خودت بخواهی', fallback: 'انتخاب دستی شهر', stage: '۲۲' },
  { kind: 'sensor', label: 'حسگرها', permissions: [], reason: 'برای نمایش حرکت، نور و باتری', humanPermissions: 'بدون مجوز اضافه', fallback: 'نمایش مقدار پیش‌فرض', stage: '۲۲' },
  { kind: 'notifications', label: 'اعلان‌ها', permissions: ['android.permission.POST_NOTIFICATIONS'], reason: 'برای یادآوری سفارش و زمان‌بندی', humanPermissions: 'فرستادن اعلان', fallback: 'نمایش پیام داخل برنامه', stage: '۲۳' },
  { kind: 'payment', label: 'پرداخت', permissions: [], reason: 'برای پرداخت داخل برنامه', humanPermissions: 'بدون مجوز اندروید', fallback: 'پرداخت در محل', stage: '۲۴' },
];

export function capabilityDef(kind: string): CapabilityDef | undefined {
  return CAPABILITY_CATALOG.find((c) => c.kind === kind);
}

export function makeCapability(kind: string, id?: string, enabled = true): NativeCapability {
  const def = capabilityDef(kind);
  if (!def) throw new Error(`قابلیت «${kind}» شناخته نشد`);
  return {
    id: id ?? `cap_${kind}`,
    kind,
    enabled,
    permissions: enabled ? [...def.permissions] : [],
    reason: def.reason,
  };
}

/** گزارش مجوزهای خروجی به زبان آدمیزاد. */
export function capabilityReport(ir: ProjectIr): { enabled: string[]; permissions: string[]; lines: string[] } {
  const enabled = ir.native.capabilities.filter((c) => c.enabled);
  const permissions = Array.from(new Set(enabled.flatMap((c) => c.permissions)));
  const lines = enabled.map((c) => {
    const def = capabilityDef(c.kind);
    return `${def?.label ?? c.kind}: ${def?.humanPermissions ?? 'بدون مجوز'}`;
  });
  if (!lines.length) lines.push('این برنامه هیچ مجوز اضافه‌ای نمی‌گیرد.');
  return { enabled: enabled.map((c) => c.kind), permissions, lines };
}

export interface PermissionPromptResult {
  granted: boolean;
  fallback: boolean;
  message: string;
}

/** درخواست مجوز فقط در لحظه‌ی نیاز؛ اگر کاربر رد کرد حالت جایگزین برگردانده می‌شود. */
export function permissionResult(kind: string, granted: boolean): PermissionPromptResult {
  const def = capabilityDef(kind);
  if (!def) return { granted: false, fallback: true, message: 'این قابلیت شناخته نشد.' };
  if (granted) return { granted: true, fallback: false, message: `${def.label} آماده است.` };
  return {
    granted: false,
    fallback: true,
    message: `دسترسی ${def.label} داده نشد؛ به‌جایش ${def.fallback} استفاده می‌شود.`,
  };
}

/** حذف قابلیت مجوزش را هم برمی‌دارد و برعکس. */
export function syncCapability(cap: NativeCapability, enabled: boolean): NativeCapability {
  const def = capabilityDef(cap.kind);
  if (!def) return cap;
  return { ...cap, enabled, permissions: enabled ? [...def.permissions] : [] };
}

export function validateCapability(cap: NativeCapability): string[] {
  const errors: string[] = [];
  const def = capabilityDef(cap.kind);
  if (!def) return [`قابلیت «${cap.kind}» شناخته نشد.`];
  if (!cap.reason.trim()) errors.push('دلیل انسانی قابلیت خالی است.');
  const expected = [...def.permissions].sort().join(',');
  const actual = [...cap.permissions].sort().join(',');
  if (!cap.enabled && cap.permissions.length > 0) errors.push('قابلیت خاموش نباید مجوز داشته باشد.');
  else if (cap.enabled && expected !== actual) errors.push('مجوزهای قابلیت باید دقیقاً کمینه باشند.');
  return errors;
}
