// بسته‌بندی سه سیستم (مراحل ۴۸ و ۴۹): نصب‌کننده‌ی تمیز، میان‌بر، حذف بی‌خطر و کی‌چین سیستم‌عامل
export type PlatformId = 'windows' | 'macos' | 'linux';

export interface KeychainPolicy {
  backend: 'windows-credential-manager' | 'macos-keychain' | 'linux-secret-service' | 'memory-only';
  label: string;
  available: boolean;
  storesOnDisk: boolean;
  message: string;
}

export interface PlatformPackageSpec {
  id: PlatformId;
  label: string;
  runner: string;
  installer: string;
  formats: string[];
  shortcutLocations: string[];
  installDirPattern: string;
  preservedPaths: string[];
  adminRequired: false;
  sdkBundled: false;
  keychainBackend: KeychainPolicy['backend'];
  signingNote: string;
  cleanInstallSteps: string[];
  maxInstallerMb: number;
}

export interface InstallerPlan {
  platform: PlatformId;
  version: string;
  artifact: string;
  formats: string[];
  sizeMb: number;
  underSizeCap: boolean;
  shortcuts: string[];
  preservedPaths: string[];
  uninstallSteps: string[];
  adminRequired: false;
  sdkBundled: false;
  keychain: KeychainPolicy;
  signingNote: string;
  checks: string[];
}

export const PLATFORM_PACKAGES: Record<PlatformId, PlatformPackageSpec> = {
  windows: {
    id: 'windows',
    label: 'ویندوز',
    runner: 'windows-latest',
    installer: 'NSIS setup',
    formats: ['exe'],
    shortcutLocations: ['دسکتاپ', 'منوی استارت'],
    installDirPattern: '%LOCALAPPDATA%/Andia',
    preservedPaths: [
      '%APPDATA%/ir.andia.desktop/projects',
      '%USERPROFILE%/.andia/keystore',
      '%LOCALAPPDATA%/andia/cache',
    ],
    adminRequired: false,
    sdkBundled: false,
    keychainBackend: 'windows-credential-manager',
    signingNote: 'بسته‌ی داخلی با برچسب روشن؛ امضای کد مالک ریلیز نهایی است.',
    cleanInstallSteps: [
      'نصب با کاربر عادی و بدون ادمین',
      'ساخت میان‌بر دسکتاپ و منوی استارت',
      'اجرای اول و باز شدن بوم بدون خطا',
      'ساخت APK قالب فروشگاه با Doctor',
      'حذف و نصب دوباره با حفظ پروژه و کی‌استور',
    ],
    maxInstallerMb: 45,
  },
  macos: {
    id: 'macos',
    label: 'مک',
    runner: 'macos-15',
    installer: 'DMG',
    formats: ['dmg', 'app'],
    shortcutLocations: ['Applications', 'Dock (اختیاری)'],
    installDirPattern: '/Applications/Andia.app',
    preservedPaths: [
      '~/Library/Application Support/ir.andia.desktop/projects',
      '~/.andia/keystore',
      '~/Library/Caches/ir.andia.desktop',
    ],
    adminRequired: false,
    sdkBundled: false,
    keychainBackend: 'macos-keychain',
    signingNote: 'بسته‌ی داخلی بدون نوتاریزیشن و با برچسب روشن؛ امضا و نوتاریزیشن کار مالک ریلیز نهایی است.',
    cleanInstallSteps: [
      'باز کردن DMG و کشیدن به Applications',
      'اجرای اول و باز شدن بوم',
      'ساخت APK قالب فروشگاه با Doctor',
      'حذف برنامه با حفظ پروژه و کی‌استور در Application Support',
    ],
    maxInstallerMb: 45,
  },
  linux: {
    id: 'linux',
    label: 'لینوکس',
    runner: 'ubuntu-latest',
    installer: 'AppImage و deb',
    formats: ['AppImage', 'deb'],
    shortcutLocations: ['منوی برنامه‌ها (.desktop)'],
    installDirPattern: '/opt/Andia یا ~/Applications/Andia.AppImage',
    preservedPaths: [
      '~/.config/ir.andia.desktop/projects',
      '~/.andia/keystore',
      '~/.cache/andia',
    ],
    adminRequired: false,
    sdkBundled: false,
    keychainBackend: 'linux-secret-service',
    signingNote: 'بسته‌ی داخلی؛ امضای مخزن مالک ریلیز نهایی است و اجرا بدون نصب اجباری وابستگی سنگین است.',
    cleanInstallSteps: [
      'اجرای AppImage بدون نصب یا نصب deb با کاربر عادی',
      'ساخت میان‌بر .desktop',
      'اجرای اول و ساخت APK قالب فروشگاه',
      'حذف بسته با حفظ ~/.config و کی‌استور',
    ],
    maxInstallerMb: 50,
  },
};

export function platformPackage(platform: PlatformId): PlatformPackageSpec {
  const spec = PLATFORM_PACKAGES[platform];
  if (!spec) throw new Error('سیستم‌عامل بسته‌بندی پشتیبانی نمی‌شود.');
  return spec;
}

export function keychainPolicy(platform: PlatformId, available = true): KeychainPolicy {
  const spec = platformPackage(platform);
  if (!available) {
    return {
      backend: 'memory-only',
      label: 'حافظه‌ی موقت',
      available: false,
      storesOnDisk: false,
      message: 'کی‌چین سیستم‌عامل در دسترس نیست؛ کلید فقط تا بستن برنامه در حافظه می‌ماند و روی دیسک نوشته نمی‌شود.',
    };
  }
  const label =
    spec.keychainBackend === 'windows-credential-manager'
      ? 'Windows Credential Manager'
      : spec.keychainBackend === 'macos-keychain'
        ? 'macOS Keychain'
        : 'Secret Service لینوکس';
  return {
    backend: spec.keychainBackend,
    label,
    available: true,
    storesOnDisk: true,
    message: `کلید در ${label} نگه داشته می‌شود و فقط چهار حرف آخرش در رابط دیده می‌شود.`,
  };
}

const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function planInstaller(
  platform: PlatformId,
  version: string,
  sizeMb: number,
  keychainAvailable = true,
): InstallerPlan {
  const spec = platformPackage(platform);
  if (!VERSION_RE.test(version.trim())) throw new Error('نسخه‌ی بسته باید مثل 0.1.0 باشد.');
  if (!Number.isFinite(sizeMb) || sizeMb <= 0) throw new Error('حجم نصب‌کننده باید عدد مثبت باشد.');
  const underSizeCap = sizeMb <= spec.maxInstallerMb;
  const ext = spec.formats[0] === 'exe' ? 'exe' : spec.formats[0] === 'dmg' ? 'dmg' : 'AppImage';
  const artifact = `Andia_${version}_${platform}.${ext}`;
  const keychain = keychainPolicy(platform, keychainAvailable);
  return {
    platform,
    version,
    artifact,
    formats: [...spec.formats],
    sizeMb: Math.round(sizeMb * 100) / 100,
    underSizeCap,
    shortcuts: [...spec.shortcutLocations],
    preservedPaths: [...spec.preservedPaths],
    uninstallSteps: [
      'حذف فایل‌های برنامه و میان‌برها',
      'نگه داشتن پروژه‌ها و کی‌استور کاربر',
      'پاک‌سازی کامل فقط با انتخاب صریح و جدا',
    ],
    adminRequired: false,
    sdkBundled: false,
    keychain,
    signingNote: spec.signingNote,
    checks: [...spec.cleanInstallSteps],
  };
}

export function validateInstallerPlan(plan: InstallerPlan): string[] {
  const issues: string[] = [];
  const spec = PLATFORM_PACKAGES[plan.platform];
  if (!spec) return ['سیستم‌عامل پشتیبانی نمی‌شود.'];
  if (plan.sdkBundled) issues.push('SDK اندروید نباید داخل نصب‌کننده باشد؛ با Doctor و رضایت می‌آید.');
  if (plan.adminRequired) issues.push('کار عادی نباید ادمین بخواهد.');
  if (!plan.underSizeCap) issues.push(`حجم ${plan.sizeMb}MB از سقف ${spec.maxInstallerMb}MB بیشتر است.`);
  if (plan.preservedPaths.length === 0) issues.push('مسیر پروژه/کی‌استور برای حفظ در حذف مشخص نیست.');
  if (plan.shortcuts.length === 0) issues.push('میان‌بر نصب مشخص نیست.');
  if (!VERSION_RE.test(plan.version)) issues.push('نسخه‌ی بسته معتبر نیست.');
  return issues;
}

export function simulateInstallUninstall(
  platform: PlatformId,
  existing: { projects: boolean; keystore: boolean },
  mode: 'normal' | 'clean-wipe' = 'normal',
): {
  installed: boolean;
  shortcutCreated: boolean;
  uninstalled: boolean;
  projectsKept: boolean;
  keystoreKept: boolean;
  appFilesRemoved: boolean;
  message: string;
} {
  const spec = platformPackage(platform);
  const installed = true;
  const shortcutCreated = spec.shortcutLocations.length > 0;
  const appFilesRemoved = true;
  if (mode === 'clean-wipe') {
    return {
      installed,
      shortcutCreated,
      uninstalled: true,
      projectsKept: false,
      keystoreKept: false,
      appFilesRemoved,
      message: 'پاک‌سازی کامل انتخاب شد؛ پروژه‌ها و کی‌استور هم پاک شدند.',
    };
  }
  return {
    installed,
    shortcutCreated,
    uninstalled: true,
    projectsKept: existing.projects,
    keystoreKept: existing.keystore,
    appFilesRemoved,
    message: 'برنامه و میان‌برها حذف شدند؛ پروژه‌ها و کی‌استور کاربر دست‌نخورده ماندند.',
  };
}

export function platformSummary(platform: PlatformId): string {
  const spec = platformPackage(platform);
  return `${spec.label}: ${spec.installer} · بدون SDK و بدون ادمین · کی‌چین ${spec.keychainBackend}`;
}
