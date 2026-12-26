// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  PLATFORM_PACKAGES,
  keychainPolicy,
  planInstaller,
  platformSummary,
  simulateInstallUninstall,
  validateInstallerPlan,
  type PlatformId,
} from '../src/release/packaging';

const PLATFORMS: PlatformId[] = ['windows', 'macos', 'linux'];

describe('بسته‌بندی سه سیستم (مراحل ۴۸ و ۴۹)', () => {
  it('قرارداد requires: هر سه سیستم نصب‌کننده‌ی تمیز بدون SDK و بدون ادمین با حذف حفظ‌کننده دارند', () => {
    for (const id of PLATFORMS) {
      const spec = PLATFORM_PACKAGES[id];
      expect(spec.sdkBundled).toBe(false);
      expect(spec.adminRequired).toBe(false);
      expect(spec.preservedPaths.some((p) => p.includes('projects'))).toBe(true);
      expect(spec.preservedPaths.some((p) => p.includes('keystore'))).toBe(true);
      expect(spec.shortcutLocations.length).toBeGreaterThan(0);
      const plan = planInstaller(id, '0.1.0', 22.5);
      expect(validateInstallerPlan(plan)).toEqual([]);
      expect(plan.artifact).toContain('Andia_0.1.0_');
      expect(plan.checks.length).toBeGreaterThanOrEqual(3);
      expect(platformSummary(id)).toContain('بدون SDK');
    }
    expect(PLATFORM_PACKAGES.windows.formats).toContain('exe');
    expect(PLATFORM_PACKAGES.macos.formats).toContain('dmg');
    expect(PLATFORM_PACKAGES.linux.formats).toContain('AppImage');
  });

  it('قرارداد ensures: حذف عادی پروژه و کی‌استور را نگه می‌دارد و پاک‌سازی کامل فقط صریح است', () => {
    for (const id of PLATFORMS) {
      const normal = simulateInstallUninstall(id, { projects: true, keystore: true });
      expect(normal.installed).toBe(true);
      expect(normal.shortcutCreated).toBe(true);
      expect(normal.uninstalled).toBe(true);
      expect(normal.appFilesRemoved).toBe(true);
      expect(normal.projectsKept).toBe(true);
      expect(normal.keystoreKept).toBe(true);
      const wipe = simulateInstallUninstall(id, { projects: true, keystore: true }, 'clean-wipe');
      expect(wipe.projectsKept).toBe(false);
      expect(wipe.keystoreKept).toBe(false);
    }
  });

  it('کی‌چین هر سیستم و حالت نبود دسترسی پیام روشن می‌دهد', () => {
    expect(keychainPolicy('windows', true).backend).toBe('windows-credential-manager');
    expect(keychainPolicy('macos', true).backend).toBe('macos-keychain');
    expect(keychainPolicy('linux', true).backend).toBe('linux-secret-service');
    for (const id of PLATFORMS) {
      const missing = keychainPolicy(id, false);
      expect(missing.available).toBe(false);
      expect(missing.backend).toBe('memory-only');
      expect(missing.storesOnDisk).toBe(false);
      expect(missing.message).toContain('حافظه');
      const plan = planInstaller(id, '1.2.3', 20, false);
      expect(plan.keychain.backend).toBe('memory-only');
      expect(validateInstallerPlan(plan)).toEqual([]);
    }
  });

  it('خطاها: نسخه‌ی بد، حجم منفی و عبور از سقف حجم رد می‌شود', () => {
    expect(() => planInstaller('windows', 'v1', 20)).toThrow();
    expect(() => planInstaller('windows', '0.1.0', 0)).toThrow();
    const huge = planInstaller('windows', '0.1.0', 99);
    expect(huge.underSizeCap).toBe(false);
    expect(validateInstallerPlan(huge).some((x) => x.includes('حجم'))).toBe(true);
    const bad = { ...planInstaller('windows', '0.1.0', 20), sdkBundled: true, adminRequired: true, shortcuts: [], preservedPaths: [] };
    const issues = validateInstallerPlan(bad as unknown as import('../src/release/packaging').InstallerPlan);
    expect(issues.length).toBeGreaterThanOrEqual(3);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب سیستم/نسخه/حجم/کی‌چین/داده‌ی قبلی سالم می‌ماند', () => {
    for (let i = 0; i < 512; i += 1) {
      const platform = PLATFORMS[i % PLATFORMS.length];
      const spec = PLATFORM_PACKAGES[platform];
      const major = i % 9;
      const version = `${major}.${i % 7}.${i % 5}`;
      const size = 5 + (i % 60) * 0.7;
      const available = i % 3 !== 0;
      const plan = planInstaller(platform, version, size, available);
      expect(plan.platform, `seed=${i}`).toBe(platform);
      expect(plan.underSizeCap).toBe(size <= spec.maxInstallerMb);
      expect(plan.keychain.available).toBe(available);
      expect(validateInstallerPlan(plan).length === 0).toBe(plan.underSizeCap);
      const sim = simulateInstallUninstall(platform, { projects: i % 2 === 0, keystore: i % 4 !== 0 }, i % 11 === 0 ? 'clean-wipe' : 'normal');
      if (i % 11 === 0) {
        expect(sim.projectsKept).toBe(false);
        expect(sim.keystoreKept).toBe(false);
      } else {
        expect(sim.projectsKept).toBe(i % 2 === 0);
        expect(sim.keystoreKept).toBe(i % 4 !== 0);
      }
    }
  });
});
