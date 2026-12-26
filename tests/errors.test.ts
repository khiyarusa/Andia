// @vitest-environment node
import { describe, expect, it } from 'vitest';
import shopJson from '../src/generated/shop-template.json';
import type { ProjectIr } from '../src/ir/types';
import { errorCatalog, mapBuildError, sanitizeBuildRaw } from '../src/errors/gradle';

const shop = shopJson as unknown as ProjectIr;

describe('نگاشت خطای Gradle/Kotlin/Compose به زبان ساده (مرحله ۴۴)', () => {
  it('قرارداد: همه‌ی خطاهای رایج کاتالوگ دارای پیام، راه رفع و جزء مقصر هستند', () => {
    for (const item of errorCatalog()) {
      const mapped = mapBuildError(item.sample, shop);
      expect(mapped.title.length).toBeGreaterThan(3);
      expect(mapped.simple.length).toBeGreaterThan(10);
      expect(mapped.fix.length).toBeGreaterThan(0);
      expect(mapped.rawDetails).toBeTruthy();
      expect(mapped.culprit.length).toBeGreaterThan(0);
      expect(mapped.title).toBe(item.title);
    }
    const nodeId = shop.pages[0].root.children[0]?.id ?? shop.pages[0].root.id;
    const hit = mapBuildError(`e: file:///x/Screens.kt:3 Unresolved reference: ${nodeId}`, shop);
    expect(hit.code).toBe('compile');
    expect(hit.pageId).toBe(shop.pages[0].id);
    expect(hit.nodeId).toBeTruthy();
    expect(hit.culprit).toContain(nodeId);
  });

  it('خطای ناشناخته هم پیام انسانی و راه گزارش دارد و راز حذف می‌شود', () => {
    const mapped = mapBuildError('weird gradle explosion\nAPI_KEY=sk-secret-demo-value\ntoken=abc');
    expect(mapped.code).toBe('unknown');
    expect(mapped.simple).toContain('Gradle');
    expect(mapped.rawDetails).not.toContain('sk-secret-demo-value');
    expect(mapped.rawDetails).not.toContain('token=abc');
    expect(sanitizeBuildRaw('a\npassword=x\nb', ['x'])).toBe('a\nb');
  });

  it('ویژگی‌محور: ۵۱۲ متن خراب/تصادفی همیشه خروجی انسانی بدون راز می‌دهد', () => {
    const samples = ['sdk location not found', 'could not resolve', 'unsupported class file', 'unresolved reference', 'aapt2 error', 'permission denied', 'outofmemory', 'keystore error', 'mystery'];
    for (let i = 0; i < 512; i += 1) {
      const secret = `tok-${i}-secret`;
      const raw = `${samples[i % samples.length]} item=${i}\npassword=${secret}\nAPI_KEY ${secret}\nend`;
      const mapped = mapBuildError(raw, shop);
      expect(mapped.title.length).toBeGreaterThan(2);
      expect(mapped.simple.length).toBeGreaterThan(5);
      expect(mapped.fix.length).toBeGreaterThan(0);
      expect(mapped.rawDetails.includes(secret), `seed=${i}`).toBe(false);
      expect(mapped.culprit.length).toBeGreaterThan(0);
    }
  });
});
