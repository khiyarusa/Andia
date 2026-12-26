// Doctor کامل SDK/JDK/Gradle، کش آفلاین، ادامه‌ی دانلود، آینه و تعمیر نصب ناقص (مرحله ۴۳)
export interface ToolPaths {
  javaHome: string | null;
  gradleBin: string | null;
  androidHome: string | null;
  cacheDir: string;
}

export interface InstallFinding {
  tool: 'jdk' | 'gradle' | 'androidSdk' | 'buildTools' | 'platform';
  present: boolean;
  incomplete: boolean;
  detail: string;
}

export interface DownloadPlanItem {
  id: string;
  title: string;
  sizeMb: number;
  url: string;
  mirrorUrl: string;
  checksum: string;
  startByte: number;
  consentRequired: true;
  resumable: boolean;
}

export interface DownloadProgress {
  id: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  state: 'queued' | 'running' | 'paused' | 'cancelled' | 'done' | 'failed';
  message: string;
}

export interface DoctorFullReport {
  findings: InstallFinding[];
  ready: boolean;
  repairs: string[];
  downloads: DownloadPlanItem[];
  mirror: string;
  cacheNote: string;
}

export interface MirrorConfig {
  official: string;
  mirror: string;
  speedNote: string;
}

export const OFFICIAL_MIRROR = 'https://dl.google.com/android/repository';
export const DEFAULT_IRAN_MIRROR = 'https://mirror.andia.local/android';

export function resolveMirror(custom?: string | null): MirrorConfig {
  const trimmed = (custom ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { official: OFFICIAL_MIRROR, mirror: OFFICIAL_MIRROR, speedNote: 'منبع رسمی Google؛ پایدار و پیش‌فرض.' };
  }
  if (!/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[A-Za-z0-9._~/-]*)?$/.test(trimmed)) {
    throw new Error('آدرس آینه باید https کامل و بدون فاصله باشد.');
  }
  if (/dl\.google\.com/.test(trimmed)) {
    return { official: OFFICIAL_MIRROR, mirror: trimmed, speedNote: 'آینه روی منبع رسمی تنظیم شده است.' };
  }
  return { official: OFFICIAL_MIRROR, mirror: trimmed, speedNote: 'آینه‌ی قابل تنظیم؛ اگر کند یا قطع بود به منبع رسمی برگرد.' };
}

export function inspectInstallation(paths: ToolPaths): InstallFinding[] {
  const has = (p: string | null) => Boolean(p && p.trim());
  const list: InstallFinding[] = [
    { tool: 'jdk', present: has(paths.javaHome), incomplete: false, detail: has(paths.javaHome) ? 'JDK پیدا شد.' : 'JDK 17 نصب نیست.' },
    { tool: 'gradle', present: has(paths.gradleBin), incomplete: false, detail: has(paths.gradleBin) ? 'Gradle پیدا شد.' : 'Gradle 9.8.1 پیدا نشد.' },
    { tool: 'androidSdk', present: has(paths.androidHome), incomplete: false, detail: has(paths.androidHome) ? 'پوشه‌ی SDK تنظیم است.' : 'پوشه‌ی SDK تنظیم نیست.' },
    { tool: 'buildTools', present: has(paths.androidHome), incomplete: false, detail: 'build-tools 36.0.0' },
    { tool: 'platform', present: has(paths.androidHome), incomplete: false, detail: 'platform android-37.2' },
  ];
  return list;
}

export function markIncomplete(findings: InstallFinding[], tool: InstallFinding['tool'], detail: string): InstallFinding[] {
  return findings.map((f) => (f.tool === tool ? { ...f, present: false, incomplete: true, detail } : f));
}

export function planFullDoctor(
  paths: ToolPaths,
  findings: InstallFinding[],
  downloads: { id: string; title: string; sizeMb: number; path: string; checksum: string }[],
  partialBytes: Record<string, number> = {},
  customMirror?: string | null,
): DoctorFullReport {
  const mirror = resolveMirror(customMirror);
  const ready = findings.every((f) => f.present && !f.incomplete);
  const repairs = findings.filter((f) => f.incomplete).map((f) => `تعمیر نصب ناقص ${f.tool}: ${f.detail}`);
  const items: DownloadPlanItem[] = ready
    ? []
    : downloads.map((d) => {
        const startByte = Math.max(0, Math.min(partialBytes[d.id] ?? 0, d.sizeMb * 1024 * 1024));
        return {
          id: d.id,
          title: d.title,
          sizeMb: d.sizeMb,
          url: mirror.official,
          mirrorUrl: `${mirror.mirror}/${d.path}`,
          checksum: d.checksum,
          startByte,
          consentRequired: true,
          resumable: startByte > 0,
        };
      });
  return {
    findings,
    ready,
    repairs,
    downloads: items,
    mirror: mirror.mirror,
    cacheNote: `کش آفلاین در ${paths.cacheDir || 'پوشه‌ی پیش‌فرض'} نگه داشته می‌شود و دانلود قطع‌شده از همان‌جا ادامه پیدا می‌کند.`,
  };
}

export function advanceDownload(item: DownloadPlanItem, receivedBytes: number): DownloadProgress {
  const totalBytes = item.sizeMb * 1024 * 1024;
  const received = Math.max(item.startByte, Math.min(totalBytes, receivedBytes));
  const percent = totalBytes ? Math.min(100, Math.round((received / totalBytes) * 100)) : 100;
  return {
    id: item.id,
    receivedBytes: received,
    totalBytes,
    percent,
    state: received >= totalBytes ? 'done' : 'running',
    message: received >= totalBytes ? 'دانلود کامل شد.' : `${percent}٪ از ${item.sizeMb} مگابایت`,
  };
}

export function cancelDownload(item: DownloadPlanItem, receivedBytes: number): DownloadProgress {
  const progress = advanceDownload(item, receivedBytes);
  return { ...progress, state: 'cancelled', message: 'دانلود لغو شد؛ بخش دانلودشده در کش می‌ماند تا بعد ادامه یابد.' };
}

export function retryFromCache(item: DownloadPlanItem, savedBytes: number): DownloadPlanItem {
  const total = item.sizeMb * 1024 * 1024;
  const startByte = Math.max(0, Math.min(savedBytes, total));
  return { ...item, startByte, resumable: startByte > 0 };
}
