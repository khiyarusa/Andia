// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import {
  ProjectStore,
  diffProjects,
  exportBundleText,
  importBundleText,
  memoryStorage,
  parseProjectJson,
  projectMeta,
} from '../src/project/store';
import type { ProjectIr } from '../src/ir/types';

const base = JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('سیستم پروژه (مرحله ۱۰)', () => {
  it('قرارداد: ذخیره‌ی اتمیک، باز کردن و فهرست اخیر', () => {
    const store = new ProjectStore(memoryStorage());
    const ir = structuredClone(base);
    const meta = store.save(ir);
    expect(meta.pages).toBe(5);
    expect(meta.components).toBeGreaterThan(30);
    expect(store.open()).toEqual(ir);
    expect(store.recents()).toHaveLength(1);
    expect(store.recents()[0].meta.name).toBe(ir.app.nameFa);
    // پروژه‌ی نامعتبر نوشته نمی‌شود و نسخه‌ی قبلی سالم است
    const broken = structuredClone(ir);
    broken.app.packageId = 'Invalid Package';
    expect(() => store.save(broken)).toThrow();
    expect(store.open()).toEqual(ir);
  });

  it('قرارداد: بازیابی بعد از کرش از نسخه‌ی موقت', () => {
    const storage = memoryStorage();
    const store = new ProjectStore(storage);
    const ir = structuredClone(base);
    store.save(ir);
    const newer = structuredClone(ir);
    newer.app.nameFa = 'نسخه‌ی ناتمام';
    storage.setItem('andia.project.tmp.current', JSON.stringify(newer));
    const rec = store.recover();
    expect(rec.recovered).toBe(true);
    expect(rec.ir?.app.nameFa).toBe('نسخه‌ی ناتمام');
    expect(storage.getItem('andia.project.tmp.current')).toBeNull();
    expect(store.recover().recovered).toBe(false);
  });

  it('قرارداد: چک‌پوینت، Diff دو چک‌پوینت و صادر/وارد بدون راز', () => {
    const store = new ProjectStore(memoryStorage());
    const ir = structuredClone(base);
    store.saveCheckpoint(ir, 'اول', false, 'cp-1');
    const changed = structuredClone(ir);
    changed.app.nameFa = 'فروشگاه تازه';
    changed.theme.colors.light.primary = '#0d5a45';
    changed.pages[0].title = 'خانه‌ی تازه';
    store.saveCheckpoint(changed, 'دوم', true, 'cp-2');
    expect(store.checkpoints()).toHaveLength(2);
    const diff = diffProjects(ir, changed);
    expect(diff.some((d) => d.path === 'app.nameFa')).toBe(true);
    expect(diff.some((d) => d.path === 'theme.light.primary')).toBe(true);
    expect(diff.some((d) => d.path === 'pages.page_home.title')).toBe(true);
    expect(diffProjects(ir, ir)).toEqual([]);

    const text = exportBundleText(changed);
    expect(text).not.toContain('apiKey');
    const imported = importBundleText(text);
    expect(imported.ir.app.nameFa).toBe('فروشگاه تازه');
    expect(imported.report.pages).toBe(5);
    expect(imported.report.locales).toBeGreaterThanOrEqual(1);
    const fakeSecret = ['sk', 'abcdefghijklmnopqrstuvwxyz', '1234567890'].join('-');
    const leaked = text.replace('فروشگاه تازه', fakeSecret);
    expect(() => importBundleText(leaked)).toThrow();
    expect(() => importBundleText('{bad')).toThrow();
    expect(() => importBundleText('{"format":"other"}')).toThrow();
    expect(parseProjectJson('{}').ok).toBe(false);
    expect(() => projectMeta({ ...ir, schemaVersion: 99 })).toThrow();
  });

  it('ویژگی‌محور: ۵۱۲ حالت ذخیره/بازیابی و Diff فهرست‌ها', () => {
    for (let i = 0; i < 512; i += 1) {
      const storage = memoryStorage();
      const store = new ProjectStore(storage);
      const ir = structuredClone(base);
      ir.app.nameFa = `برنامه ${i}`;
      ir.app.versionCode = i + 1;
      if (i % 3 === 0) {
        ir.pages[1].title = `کالاها ${i}`;
        ir.pages[1].route = `/products-${i}`;
      }
      store.save(ir, `p${i}`);
      const opened = store.open(`p${i}`)!;
      expect(opened.app.nameFa).toBe(ir.app.nameFa);
      expect(opened.app.versionCode).toBe(i + 1);
      const meta = projectMeta(opened);
      expect(meta.fingerprint).toBe(projectMeta(ir).fingerprint);
      const cp = store.saveCheckpoint(opened, `نسخه ${i}`, i % 2 === 0, `c${i}`);
      expect(cp.auto).toBe(i % 2 === 0);
      if (i % 5 === 0) {
        const diff = diffProjects(base, opened);
        expect(diff.length).toBeGreaterThan(0);
      }
    }
  });
});
