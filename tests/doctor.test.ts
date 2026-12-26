// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IRAN_MIRROR,
  OFFICIAL_MIRROR,
  advanceDownload,
  cancelDownload,
  inspectInstallation,
  markIncomplete,
  planFullDoctor,
  resolveMirror,
  retryFromCache,
  type ToolPaths,
} from '../src/doctor/doctor';

const paths: ToolPaths = {
  javaHome: '/jdk17',
  gradleBin: '/gradle',
  androidHome: '/sdk',
  cacheDir: '/cache/andia',
};

const downloads = [
  { id: 'jdk17', title: 'JDK 17', sizeMb: 180, path: 'jdk17.zip', checksum: 'sha256-1' },
  { id: 'gradle', title: 'Gradle 9.8.1', sizeMb: 130, path: 'gradle.zip', checksum: 'sha256-2' },
];

describe('Doctor کامل SDK/JDK/Gradle، کش، آینه و تعمیر (مرحله ۴۳)', () => {
  it('قرارداد: نصب سالم آماده است و نصب ناقص با رضایت و ادامه‌ی کش تعمیر می‌شود', () => {
    const healthy = inspectInstallation(paths);
    const ready = planFullDoctor(paths, healthy, downloads);
    expect(ready.ready).toBe(true);
    expect(ready.downloads).toEqual([]);
    expect(ready.mirror).toBe(OFFICIAL_MIRROR);

    const broken = markIncomplete(healthy, 'buildTools', 'build-tools ناقص است');
    const plan = planFullDoctor(paths, broken, downloads, { gradle: 4096 }, null);
    expect(plan.ready).toBe(false);
    expect(plan.repairs.length).toBe(1);
    expect(plan.downloads.length).toBe(downloads.length);
    expect(plan.downloads.every((d) => d.consentRequired)).toBe(true);
    const gradle = plan.downloads.find((d) => d.id === 'gradle')!;
    expect(gradle.startByte).toBe(4096);
    expect(gradle.resumable).toBe(true);
    expect(plan.mirror).toBe(OFFICIAL_MIRROR);
  });

  it('آینه‌ی قابل تنظیم و خطای آینه‌ی ناامن', () => {
    expect(resolveMirror(null).mirror).toBe(OFFICIAL_MIRROR);
    const mirror = resolveMirror('https://mirror.example.ir/android/');
    expect(mirror.mirror).toBe('https://mirror.example.ir/android');
    expect(resolveMirror(DEFAULT_IRAN_MIRROR).mirror).toBe(DEFAULT_IRAN_MIRROR);
    expect(() => resolveMirror('http://insecure.example')).toThrow('https');
    expect(() => resolveMirror('https://bad host/x')).toThrow('https');
    expect(() => resolveMirror('https://user@mirror.example')).toThrow('https');
  });

  it('پیشرفت، لغو، ادامه از کش و دانلود تکراری بی‌دلیل', () => {
    const plan = planFullDoctor(paths, markIncomplete(inspectInstallation(paths), 'platform', 'ناقص'), downloads);
    const item = plan.downloads[0];
    const mid = advanceDownload(item, 50 * 1024 * 1024);
    expect(mid.state).toBe('running');
    expect(mid.percent).toBeGreaterThan(0);
    const cancelled = cancelDownload(item, 50 * 1024 * 1024);
    expect(cancelled.state).toBe('cancelled');
    expect(cancelled.message).toContain('کش');
    const resumed = retryFromCache({ ...item, startByte: 0 }, 60 * 1024 * 1024);
    expect(resumed.startByte).toBe(60 * 1024 * 1024);
    expect(resumed.resumable).toBe(true);
    const done = advanceDownload(item, 999 * 1024 * 1024);
    expect(done.state).toBe('done');
    expect(done.percent).toBe(100);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب نصب/نسخه/کش/آینه تصمیم درست و بدون دانلود تکراری می‌دهد', () => {
    for (let i = 0; i < 512; i += 1) {
      const mask = i % 16;
      const localPaths: ToolPaths = {
        javaHome: mask & 1 ? '/jdk' : null,
        gradleBin: mask & 2 ? '/gradle' : null,
        androidHome: mask & 4 ? '/sdk' : null,
        cacheDir: '/cache',
      };
      let findings = inspectInstallation(localPaths);
      if (mask & 8) findings = markIncomplete(findings, 'buildTools', 'ناقص');
      const partial = { jdk17: (i * 7000) % (180 * 1024 * 1024), gradle: (i * 3000) % (130 * 1024 * 1024) };
      const mirror = i % 5 === 0 ? null : `https://mirror${i % 9}.example.ir/android`;
      const plan = planFullDoctor(localPaths, findings, downloads, partial, mirror);
      const expectedReady = (mask & 8) === 0 && Boolean(localPaths.javaHome && localPaths.gradleBin && localPaths.androidHome);
      expect(plan.ready, `seed=${i}`).toBe(expectedReady);
      if (expectedReady) {
        expect(plan.downloads, `seed=${i}`).toEqual([]);
      } else {
        expect(plan.downloads.length, `seed=${i}`).toBe(downloads.length);
        for (const d of plan.downloads) {
          expect(d.consentRequired).toBe(true);
          expect(d.startByte).toBeGreaterThanOrEqual(0);
          expect(d.startByte).toBeLessThanOrEqual(d.sizeMb * 1024 * 1024);
          const progress = advanceDownload(d, d.startByte + (i * 4096));
          expect(progress.percent).toBeGreaterThanOrEqual(0);
          expect(progress.percent).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});
