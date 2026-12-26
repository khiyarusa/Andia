// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import {
  applyCustomImport,
  importProjectText,
  migrateIrValue,
} from '../src/migration/migrate';
import { buildCustomFile } from '../src/custom/custom';
import { ProjectStore, memoryStorage } from '../src/project/store';
import { validateIr } from '../src/ir/validate';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

function legacyProject(i = 0) {
  return {
    schemaVersion: 0,
    name: `فروشگاه قدیمی ${i}`,
    package: `ir.andia.legacy${i}`,
    version: `2.${i % 10}`,
    versionCode: 5 + i,
    screens: [
      {
        id: 'page_home',
        route: '/',
        title: 'خانه',
        root: { id: 'root_home', type: 'Column', props: { padding: 'lg' }, children: [] },
      },
    ],
    data: {
      tables: [
        {
          id: 't_notes',
          name: 'notes',
          displayName: 'یادداشت‌ها',
          columns: [
            { id: 'c_id', name: 'id', dataType: 'text', displayName: 'شناسه' },
            { id: 'c_title', name: 'title', dataType: 'text', displayName: 'عنوان' },
          ],
          rows: [{ id: 'n1', title: `یادداشت ${i}` }],
        },
      ],
    },
    i18n: { defaultLocale: 'fa', locales: [{ code: 'fa', name: 'فارسی', dir: 'rtl' }], strings: { fa: { hello: `سلام ${i}` } } },
  };
}

describe('مهاجرت IR و وارد کردن پروژه (مرحله ۵۱)', () => {
  it('قرارداد: مهاجرت نسخه‌ی ۰ به ۱ بی‌اتلاف است و گزارش و مقدار حفظ‌شده می‌دهد', () => {
    const legacy = legacyProject(1);
    const before = JSON.stringify(legacy);
    const { ir, report } = migrateIrValue(legacy);
    expect(legacy).toEqual(JSON.parse(before));
    expect(ir.schemaVersion).toBe(1);
    expect(ir.app.nameFa).toBe('فروشگاه قدیمی 1');
    expect(ir.app.packageId).toBe('ir.andia.legacy1');
    expect(ir.app.versionName).toBe('2.1');
    expect(ir.pages[0].id).toBe('page_home');
    expect(ir.pages[0].root.id).toBe('root_home');
    expect(ir.data.tables[0].rows[0].title).toBe('یادداشت 1');
    expect(ir.i18n.strings.fa.hello).toBe('سلام 1');
    expect(validateIr(ir)).toEqual([]);
    expect(report.fromVersion).toBe(0);
    expect(report.toVersion).toBe(1);
    expect(report.steps[0].from).toBe(0);
    expect(report.steps[0].to).toBe(1);
    expect(report.preserved).toEqual({ pages: 1, tables: 1, rows: 1, strings: 1 });
    // پروژه‌ی نسخه‌ی فعلی هم بی‌تغییر عبور می‌کند
    const current = migrateIrValue(base());
    expect(current.report.steps).toEqual([]);
    expect(current.ir.schemaVersion).toBe(1);
  });

  it('خطاها: فیلد ناشناخته، نسخه‌ی آینده، JSON خراب و پروژه‌ی ناقص پیام انسانی می‌دهند', () => {
    expect(() => migrateIrValue({ ...legacyProject(), mystery: { keep: true } })).toThrow(/ناشناخته/);
    expect(() => migrateIrValue({ schemaVersion: 99 })).toThrow(/نسخه/);
    expect(() => migrateIrValue({ schemaVersion: 0, name: 'x', package: 'a.b', screens: [] })).toThrow(/سالم نیست/);
    expect(() => importProjectText('{bad')).toThrow(/JSON/);
    expect(() => importProjectText('[]')).toThrow(/معتبر/);
    expect(() => importProjectText(JSON.stringify({ ...legacyProject(), note: ['sk', 'abcdefghijklmnopqrstuvwxyz123'].join('-') }))).toThrow(/راز/);
  });

  it('قرارداد: وارد کردن پروژه/بسته/قالب و جزء سفارشی با چک‌پوینت قبل از تغییر', () => {
    const store = new ProjectStore(memoryStorage());
    const current = base();
    store.save(current);
    const legacyText = JSON.stringify(legacyProject(7));
    const legacy = importProjectText(legacyText, { store, currentIr: current });
    expect(legacy.kind).toBe('project');
    expect(legacy.report.fromVersion).toBe(0);
    expect(legacy.checkpointId).not.toBeNull();
    expect(store.getCheckpoint(legacy.checkpointId!)).not.toBeNull();
    expect(legacy.ir.app.nameFa).toBe('فروشگاه قدیمی 7');
    expect(legacy.summary).toContain('۱ صفحه'.replace('۱', '1'));

    const bundle = importProjectText(JSON.stringify({ format: 'andia-project', exportVersion: 1, schemaVersion: 1, ir: current }));
    expect(bundle.kind).toBe('bundle');
    expect(bundle.ir.app.nameFa).toBe(current.app.nameFa);

    const tmp = importProjectText(JSON.stringify({ format: 'andia-template', ir: current }));
    expect(tmp.kind).toBe('template');
    expect(validateIr(tmp.ir)).toEqual([]);
  });

  it('قرارداد: جزء سفارشی از فایل با Command Bus اعتبارسنجی و اعمال می‌شود', () => {
    const current = base();
    const store = new ProjectStore(memoryStorage());
    const file = buildCustomFile('ImportedCard', 'none', "@Composable\nfun ImportedCard(modifier: Modifier = Modifier) {\n    Text(\"سلام واردشده\")\n}\n", 'کارت واردشده', 0);
    const text = JSON.stringify({ format: 'andia-custom', files: [file] });
    const applied = applyCustomImport(text, current, store);
    expect(applied.checkpointId).not.toBeNull();
    expect(applied.ir.custom?.files.some((f) => f.fileName === file.fileName)).toBe(true);
    expect(validateIr(applied.ir)).toEqual([]);
    expect(current.custom?.files ?? []).toHaveLength(0);
    expect(() => applyCustomImport(JSON.stringify({ files: [] }), current)).toThrow(/ندارد/);
    expect(() => applyCustomImport(JSON.stringify({ files: [{ ...file, fileName: 'Bad.kt', code: 'WebView(x)' }] }), current)).toThrow();
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب پروژه‌ی قدیمی بدون گم شدن داده مهاجرت می‌کند', () => {
    for (let i = 0; i < 512; i += 1) {
      const legacy = legacyProject(i);
      legacy.screens[0].title = `صفحه ${i}`;
      (legacy.data.tables[0] as { rows: Record<string, unknown>[] }).rows = Array.from({ length: 1 + (i % 5) }, (_, r) => ({ id: `r${r}`, title: `ردیف ${i}-${r}` }));
      (legacy.i18n.strings.fa as Record<string, string>).extra = `متن ${i}`;
      const { ir, report } = migrateIrValue(legacy);
      expect(ir.app.nameFa, `seed=${i}`).toBe(`فروشگاه قدیمی ${i}`);
      expect(ir.pages[0].title).toBe(`صفحه ${i}`);
      expect(ir.data.tables[0].rows.length).toBe(1 + (i % 5));
      expect(report.preserved.rows).toBe(1 + (i % 5));
      expect(report.preserved.strings).toBe(2);
      expect(validateIr(ir), `seed=${i}`).toEqual([]);
      // رفت‌وبرگشت JSON و مهاجرت دوباره بی‌تغییر است
      const roundtrip = migrateIrValue(JSON.parse(JSON.stringify(ir)));
      expect(roundtrip.report.steps).toEqual([]);
      expect(JSON.stringify(roundtrip.ir)).toBe(JSON.stringify(ir));
    }
  });
});
