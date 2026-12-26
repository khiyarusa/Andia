// مدیریت شبیه‌ساز/گوشی و مسیر اصلی (مرحله ۴۱): پروفایل اندازه/نسخه، نصب و اجرا، کرش و صفحه‌ی خالی
import type { ProjectIr } from '../ir/types';

export interface DeviceProfile {
  id: string;
  name: string;
  width: number;
  height: number;
  density: number;
  apiLevels: number[];
  kind: 'emulator' | 'physical';
  weak?: boolean;
  expectedTouchMin: number;
}

export interface DeviceRunStep {
  action: 'install' | 'clear-logcat' | 'launch' | 'wait' | 'dump-ui' | 'screenshot' | 'tap' | 'type' | 'swipe' | 'check-crash';
  detail: string;
  safe: boolean;
}

export interface CrashReport {
  crashed: boolean;
  packageId: string;
  pageId: string | null;
  nodeId: string | null;
  human: string;
  frames: string[];
}

export interface DeviceTestResult {
  profileId: string;
  apiLevel: number;
  installed: boolean;
  launched: boolean;
  emptyScreen: boolean;
  crashed: boolean;
  crash?: CrashReport;
  screenshots: string[];
  passed: boolean;
}

export const DEVICE_PROFILES: DeviceProfile[] = [
  { id: 'pixel6-api35', name: 'پیکسل ۶ — اندروید ۱۵', width: 1080, height: 2400, density: 420, apiLevels: [35], kind: 'emulator', expectedTouchMin: 48 },
  { id: 'small-api30', name: 'گوشی کوچک — اندروید ۱۱', width: 720, height: 1280, density: 320, apiLevels: [30, 35], kind: 'emulator', weak: true, expectedTouchMin: 44 },
  { id: 'large-api36', name: 'گوشی بزرگ — اندروید ۱۶', width: 1440, height: 3200, density: 480, apiLevels: [36], kind: 'physical', expectedTouchMin: 48 },
];

export function deviceProfilesForApi(api: number): DeviceProfile[] {
  return DEVICE_PROFILES.filter((p) => p.apiLevels.includes(api));
}

export function safePackage(packageId: string): boolean {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageId) && packageId.length <= 100;
}

export function buildDeviceSteps(ir: ProjectIr, profile: DeviceProfile, apkPath: string): DeviceRunStep[] {
  if (!safePackage(ir.app.packageId)) throw new Error('نام بسته‌ی برنامه معتبر نیست.');
  if (!/\.apk$/.test(apkPath) || apkPath.includes(' ')) throw new Error('مسیر APK باید بدون فاصله و با پسوند .apk باشد.');
  if (!profile.apiLevels.length) throw new Error('نسخه‌ی اندروید پروفایل مشخص نیست.');
  const pkg = ir.app.packageId;
  return [
    { action: 'install', detail: `adb install -r ${apkPath}`, safe: true },
    { action: 'clear-logcat', detail: 'adb logcat -c', safe: true },
    { action: 'launch', detail: `adb shell am start -W -n ${pkg}/.generated.MainActivity`, safe: true },
    { action: 'wait', detail: `wait_for ${ir.pages.find((p) => p.id === ir.app.startPageId)?.root.id ?? 'root'}`, safe: true },
    { action: 'check-crash', detail: 'adb logcat -d -b crash', safe: true },
    { action: 'dump-ui', detail: 'adb shell uiautomator dump /sdcard/andia-ui.xml', safe: true },
    { action: 'screenshot', detail: 'adb exec-out screencap -p', safe: true },
    ...(profile.width <= 720 ? [{ action: 'screenshot' as const, detail: 'small-screen', safe: true }] : []),
  ];
}

/** نگاشت کرش اندروید به صفحه و جزء مقصر با استفاده از نام فایل/تابع کدجن. */
function findNodeId(root: ProjectIr['pages'][number]['root'], line: string): string | null {
  if (line.includes(`.${root.id}(`) || line.includes(`.${root.id}.`)) return root.id;
  for (const c of root.children) {
    const found = findNodeId(c, line);
    if (found) return found;
  }
  return null;
}

export function mapCrashLog(log: string, ir: ProjectIr): CrashReport {
  const frames = log
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.includes(' at ') || l.includes('FATAL') || l.includes('Caused by'));
  const crashed = /FATAL EXCEPTION|AndroidRuntime: |Process: .* has died/.test(log) || frames.some((f) => f.includes('FATAL'));
  const packageId = ir.app.packageId;
  if (!crashed) {
    return { crashed: false, packageId, pageId: null, nodeId: null, human: 'کرشی در لاگ نیست.', frames };
  }
  const line = frames.find((f) => f.includes(packageId)) ?? frames[0] ?? '';
  let page: ProjectIr['pages'][number] | null = null;
  let culpritNode: string | null = null;
  for (const candidate of ir.pages) {
    const found = findNodeId(candidate.root, line);
    if (found) {
      page = candidate;
      culpritNode = found;
      break;
    }
  }
  if (!page) {
    const match = line.match(/\.([A-Z][A-Za-z0-9_]*Kt)\.(\w+)/);
    const screenName = match?.[1] ?? '';
    page =
      ir.pages.find((p) => p.id.toLowerCase().includes(screenName.toLowerCase().replace(/kt$/, ''))) ??
      ir.pages.find((p) => p.id === ir.app.startPageId) ??
      null;
  }
  const pageId = page?.id ?? ir.app.startPageId;
  culpritNode = culpritNode ?? page?.root.id ?? null;
  const human = `اپ در صفحه‌ی «${page?.title ?? 'ناشناخته'}»${culpritNode ? ` نزدیک جزء «${culpritNode}»` : ''} متوقف شد؛ خطای خام در بخش جزئیات حرفه‌ای است.`;
  return { crashed: true, packageId, pageId, nodeId: culpritNode, human, frames };
}

/** تشخیص صفحه‌ی خالی از روی درخت UI: نه متن، نه دکمه، نه تصویر. */
export function isEmptyUiXml(xml: string): boolean {
  if (!/<hierarchy[\s>]/.test(xml)) throw new Error('درخت UI خوانده نشد؛ صفحه‌ی خالی یا اپ اجرا نشده.');
  const texts = [...xml.matchAll(/text="([^"]+)"/g)].map((m) => m[1].trim()).filter(Boolean);
  const clickable = /clickable="true"/.test(xml);
  const images = /class="android\.widget\.ImageView"/.test(xml);
  return texts.length === 0 && !clickable && !images;
}

export function deviceResultFromRun(input: {
  profile: DeviceProfile;
  apiLevel: number;
  installed: boolean;
  launched: boolean;
  uiXml: string;
  crashLog: string;
  ir: ProjectIr;
  screenshots: string[];
}): DeviceTestResult {
  const crash = mapCrashLog(input.crashLog, input.ir);
  const empty = input.uiXml ? isEmptyUiXml(input.uiXml) : true;
  const passed = input.installed && input.launched && !crash.crashed && !empty && input.screenshots.length > 0;
  return {
    profileId: input.profile.id,
    apiLevel: input.apiLevel,
    installed: input.installed,
    launched: input.launched,
    emptyScreen: empty,
    crashed: crash.crashed,
    crash,
    screenshots: input.screenshots,
    passed,
  };
}
