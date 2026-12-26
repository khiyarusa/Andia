// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { planAddComponent } from '../src/lib/componentFactory';
import { NATIVE_LIBRARY } from '../src/components/LibraryPanel';
import {
  advanceUpload,
  cancelUpload,
  createUpload,
  failUpload,
  formatFileSize,
  mergeUploadedJson,
  pickFileInfo,
  planImageCompression,
  selectionPolicy,
  sharePayload,
} from '../src/native/media';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('دوربین، گالری، فایل و اشتراک (مرحله ۲۱)', () => {
  it('فشرده‌سازی هوشمند، انتخاب امن فایل و آپلود با پیشرفت/لغو', () => {
    const big = planImageCompression({ id: 'a', name: 'p.jpg', kind: 'image', sizeBytes: 4_000_000, width: 4000, height: 3000 });
    expect(big.maxDimension).toBeLessThanOrEqual(1280);
    expect(big.format).toBe('webp');
    expect(big.estimatedBytes).toBeLessThan(4_000_000);
    expect(big.steps.length).toBe(3);
    const small = planImageCompression({ id: 'b', name: 's.jpg', kind: 'image', sizeBytes: 100_000, width: 800, height: 600 });
    expect(small.quality).toBeGreaterThan(big.quality);
    expect(formatFileSize(500)).toContain('بایت');
    expect(formatFileSize(2048)).toContain('کیلوبایت');
    expect(formatFileSize(3 * 1024 * 1024)).toContain('مگابایت');
    expect(pickFileInfo('../bad/name.png', 1000, 'image/png')).toMatchObject({ kind: 'image', name: '.._bad_name.png' });
    expect(selectionPolicy('image/*', { name: 'a.png', mime: 'image/png', sizeBytes: 1000 }).ok).toBe(true);
    expect(selectionPolicy('image/*', { name: 'a.pdf', mime: 'application/pdf', sizeBytes: 1000 }).ok).toBe(false);
    expect(selectionPolicy('.pdf', { name: 'a.PDF', mime: 'application/pdf', sizeBytes: 1000 }).ok).toBe(true);
    expect(selectionPolicy('*/*', { name: 'big.zip', mime: 'application/zip', sizeBytes: 20 * 1024 * 1024 }, 10).ok).toBe(false);
    let up = createUpload(1000);
    expect(up.percent).toBe(0);
    up = advanceUpload(up, 500);
    expect(up.percent).toBe(50);
    up = advanceUpload(up, 600);
    expect(up.state).toBe('done');
    expect(up.percent).toBe(100);
    expect(failUpload(createUpload(100)).state).toBe('error');
    expect(cancelUpload(createUpload(100)).state).toBe('cancelled');
    expect(sharePayload('text', 'سلام').mimeType).toBe('text/plain');
    expect(sharePayload('image', 'x').mimeType).toBe('image/webp');
    expect(mergeUploadedJson([], { url: 'https://x/1', name: 'a.webp' })).toHaveLength(1);
  });

  it('قرارداد: افزودن جزء نیتیو قابلیت و مجوز لازم را خودکار روشن می‌کند', () => {
    const bus = new CommandBus(base());
    for (const item of NATIVE_LIBRARY) {
      const plan = planAddComponent(bus.state, item.kind, 'page_home', 'home_content', 0);
      if (!('commands' in plan)) throw new Error('plan failed ' + item.kind);
      bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
      expect(validateIr(bus.state)).toEqual([]);
    }
    const kinds = bus.state.native.capabilities.filter((c) => c.enabled).map((c) => c.kind);
    for (const k of ['camera', 'gallery', 'file', 'share']) expect(kinds).toContain(k);
    bus.undo('human');
    expect(validateIr(bus.state)).toEqual([]);
  });

  it('خطاها: جزء دوربین بدون قابلیت روشن رد می‌شود', () => {
    const bus = new CommandBus(base());
    const plan = planAddComponent(bus.state, 'CameraCapture', 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan');
    const noCap = plan.commands.filter((c) => c.type !== 'nativeCapabilitySet');
    expect(() => bus.applyTransaction({ title: 'بدون قابلیت', actor: 'human', commands: noCap }, { confirmed: true })).toThrow();
    expect(bus.state.native.capabilities.some((c) => c.kind === 'camera')).toBe(false);
  });

  it('ویژگی‌محور: ۵۱۲ فایل و عکس تصادفی', () => {
    for (let i = 0; i < 512; i += 1) {
      const info = { id: `a${i}`, name: `img${i}.jpg`, kind: 'image' as const, sizeBytes: 10_000 + i * 9000, width: 400 + (i % 4000), height: 300 + (i % 3000) };
      const plan = planImageCompression(info);
      expect(plan.estimatedBytes).toBeGreaterThan(0);
      expect(plan.maxDimension).toBeLessThanOrEqual(Math.max(info.width, info.height));
      const up = advanceUpload(advanceUpload(createUpload(info.sizeBytes), i % 1000), 10_000_000);
      expect(up.state).toBe('done');
    }
  });
});
