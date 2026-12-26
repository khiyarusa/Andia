// @vitest-environment node
import { describe, expect, it } from 'vitest';
import shopJson from '../src/generated/shop-template.json';
import { buildReservationTemplate } from '../src/templates/reservation';
import type { ProjectIr } from '../src/ir/types';
import {
  DEVICE_PROFILES,
  buildDeviceSteps,
  deviceProfilesForApi,
  deviceResultFromRun,
  isEmptyUiXml,
  mapCrashLog,
  safePackage,
  type DeviceProfile,
} from '../src/device/device';

const shop = shopJson as unknown as ProjectIr;
const pkg = shop.app.packageId;

describe('مدیریت شبیه‌ساز/گوشی و مسیر اصلی (مرحله ۴۱)', () => {
  it('قرارداد requires: پروفایل‌ها، بسته‌ی امن و مسیر نصب/اجرا/کرش/اسکرین‌شات ساخته می‌شود', () => {
    expect(DEVICE_PROFILES.length).toBeGreaterThanOrEqual(3);
    expect(deviceProfilesForApi(35).length).toBeGreaterThanOrEqual(2);
    expect(safePackage(pkg)).toBe(true);
    for (const profile of DEVICE_PROFILES) {
      const steps = buildDeviceSteps(shop, profile, '/tmp/andia-shop-debug.apk');
      const actions = steps.map((s) => s.action);
      expect(actions).toContain('install');
      expect(actions).toContain('launch');
      expect(actions).toContain('check-crash');
      expect(actions).toContain('screenshot');
      expect(steps.every((s) => s.safe)).toBe(true);
    }
    expect(() => buildDeviceSteps(shop, DEVICE_PROFILES[0], 'bad path.apk')).toThrow('فاصله');
    expect(() => buildDeviceSteps({ ...shop, app: { ...shop.app, packageId: 'Bad Package!' } }, DEVICE_PROFILES[0], 'a.apk')).toThrow('بسته');
  });

  it('قرارداد ensures: کرش و صفحه‌ی خالی شکست‌اند و کرش به صفحه و جزء مقصر نگاشت می‌شود', () => {
    const page = shop.pages[0];
    const crashLog = `FATAL EXCEPTION: main\nProcess: ${pkg}, PID: 123\njava.lang.IllegalStateException: boom\n    at ${pkg}.generated.ScreensKt.${page.root.id}(Screens.kt:42)`;
    const mapped = mapCrashLog(crashLog, shop);
    expect(mapped.crashed).toBe(true);
    expect(mapped.pageId).toBe(page.id);
    expect(mapped.nodeId).toBe(page.root.id);
    expect(mapped.human).toContain(page.title);
    expect(mapCrashLog('I/chatty: nothing', shop).crashed).toBe(false);
    expect(isEmptyUiXml('<hierarchy rotation="0"></hierarchy>')).toBe(true);
    expect(isEmptyUiXml(`<hierarchy><node text="خانه" clickable="true" class="android.widget.Button"/></hierarchy>`)).toBe(false);
    expect(() => isEmptyUiXml('not xml')).toThrow('درخت UI');
    const failed = deviceResultFromRun({
      profile: DEVICE_PROFILES[0],
      apiLevel: 35,
      installed: true,
      launched: true,
      uiXml: '<hierarchy></hierarchy>',
      crashLog,
      ir: shop,
      screenshots: ['01.png'],
    });
    expect(failed.passed).toBe(false);
    expect(failed.crashed).toBe(true);
    expect(failed.emptyScreen).toBe(true);
    const ok = deviceResultFromRun({
      profile: DEVICE_PROFILES[0],
      apiLevel: 35,
      installed: true,
      launched: true,
      uiXml: `<hierarchy><node text="خانه" clickable="true" class="android.widget.Button"/></hierarchy>`,
      crashLog: '',
      ir: shop,
      screenshots: ['01.png'],
    });
    expect(ok.passed).toBe(true);
    expect(ok.crash?.crashed).toBe(false);
  });

  it('ویژگی‌محور: ۵۱۲ حالت پروفایل/اندروید/کرش/درخت UI تصمیم درست تست را می‌دهد', () => {
    const templates = [shop, buildReservationTemplate()];
    let crashes = 0;
    let passes = 0;
    for (let i = 0; i < 512; i += 1) {
      const ir = templates[i % templates.length];
      const profile: DeviceProfile = DEVICE_PROFILES[i % DEVICE_PROFILES.length];
      const api = profile.apiLevels[i % profile.apiLevels.length];
      const shouldCrash = i % 5 === 0;
      const empty = i % 7 === 0;
      const log = shouldCrash
        ? `FATAL EXCEPTION: main\n    at ${ir.app.packageId}.generated.ScreensKt.${ir.app.startPageId}(Screens.kt:${i})`
        : '';
      const xml = empty
        ? '<hierarchy rotation="0"></hierarchy>'
        : `<hierarchy><node text="صفحه ${i}" clickable="true" class="android.widget.Button" bounds="[0,0][100,100]"/></hierarchy>`;
      const result = deviceResultFromRun({
        profile,
        apiLevel: api,
        installed: i % 11 !== 0,
        launched: i % 13 !== 0,
        uiXml: xml,
        crashLog: log,
        ir,
        screenshots: i % 17 === 0 ? [] : ['01-home.png'],
      });
      if (shouldCrash) crashes += 1;
      if (result.passed) passes += 1;
      expect(result.crashed, `seed=${i}`).toBe(shouldCrash);
      expect(result.emptyScreen, `seed=${i}`).toBe(empty);
      if (shouldCrash || empty || i % 11 === 0 || i % 13 === 0 || i % 17 === 0) {
        expect(result.passed, `seed=${i}`).toBe(false);
      } else {
        expect(result.passed, `seed=${i}`).toBe(true);
      }
    }
    expect(crashes).toBeGreaterThan(80);
    expect(passes).toBeGreaterThan(150);
  });
});
