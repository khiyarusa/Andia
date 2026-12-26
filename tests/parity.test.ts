// @vitest-environment node
import { describe, expect, it } from 'vitest';
import shopJson from '../src/generated/shop-template.json';
import { buildReservationTemplate } from '../src/templates/reservation';
import { buildEducationTemplate } from '../src/templates/education';
import type { ProjectIr } from '../src/ir/types';
import {
  PLATFORM_NOTES,
  androidUiSnapshot,
  compareParity,
  gridDiff,
  nodeText,
  paritySummary,
  parseAndroidUiXml,
  previewTree,
  type UiNodeSnapshot,
} from '../src/parity/parity';

const shop = shopJson as unknown as ProjectIr;

function xmlFor(nodes: UiNodeSnapshot[], override: Partial<Record<string, string>> = {}): string {
  const body = nodes
    .map((n, i) => {
      const id = override[`id:${n.id}`] ?? n.id;
      const text = override[`text:${n.id}`] ?? n.text;
      const clickable = override[`click:${n.id}`] ?? String(n.clickable);
      return `<node resource-id="${id}" class="${n.clickable ? 'android.widget.Button' : 'android.widget.TextView'}" text="${text}" content-desc="" clickable="${clickable}" enabled="true" bounds="[0,${i * 10}][100,${i * 10 + 40}]" />`;
    })
    .join('');
  return `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${body}</hierarchy>`;
}

describe('چارچوب برابری پیش‌نمایش و خروجی (مرحله ۴۰)', () => {
  it('قرارداد requires: IR معتبر و خروجی درخت UI کامل، رانش صفر می‌دهد', () => {
    for (const ir of [shop, buildReservationTemplate(), buildEducationTemplate()]) {
      const tree = previewTree(ir);
      expect(tree.length).toBeGreaterThan(2);
      const report = compareParity(ir, xmlFor(tree));
      expect(report.drift).toEqual([]);
      expect(report.passed).toBe(true);
      expect(report.textCompared).toBe(tree.length);
      expect(paritySummary(report)).toContain('برابری برقرار');
      expect(PLATFORM_NOTES.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('قرارداد ensures: هر نوع رانش با صفحه و جزء مقصر گزارش می‌شود', () => {
    const tree = previewTree(shop);
    const first = tree[0];
    const button = tree.find((n) => n.clickable) ?? tree[0];
    const missing = compareParity(shop, xmlFor(tree.filter((n) => n.id !== first.id)));
    expect(missing.passed).toBe(false);
    expect(missing.drift[0].kind).toBe('missing-in-output');
    expect(missing.drift[0].nodeId).toBe(first.id);
    expect(missing.drift[0].pageId).toBe(shop.app.startPageId);
    const wrongText = compareParity(shop, xmlFor(tree, { [`text:${first.id}`]: 'متن عوضی' }));
    expect(wrongText.drift.some((d) => d.kind === 'text-mismatch' && d.nodeId === first.id)).toBe(true);
    const notClickable = compareParity(shop, xmlFor(tree, { [`click:${button.id}`]: 'false' }));
    expect(notClickable.drift.some((d) => d.kind === 'touch-mismatch' && d.nodeId === button.id)).toBe(true);
    const extra = compareParity(shop, xmlFor([...tree, { id: 'ghost_node', type: 'Text', text: 'اضافه', clickable: false, pageId: shop.app.startPageId }]));
    expect(extra.drift.some((d) => d.kind === 'extra-in-output' && d.nodeId === 'ghost_node')).toBe(true);
  });

  it('خطاها: دی‌آمپ خراب و اندازه‌ی ناهمخوان پیام انسانی می‌دهند', () => {
    expect(() => parseAndroidUiXml('<not-hierarchy />')).toThrow('خراب');
    expect(() => parseAndroidUiXml('<hierarchy></hierarchy>')).toThrow('خراب');
    expect(() => gridDiff({ width: 2, height: 2, rgba: new Uint8Array(16) }, { width: 3, height: 2, rgba: new Uint8Array(24) })).toThrow('اندازه‌ی تصویر');
    expect(() => gridDiff({ width: 2, height: 2, rgba: new Uint8Array(4) }, { width: 2, height: 2, rgba: new Uint8Array(16) })).toThrow('پیکسل');
    const parsed = androidUiSnapshot(xmlFor(previewTree(shop).slice(0, 1)));
    expect(parsed.length).toBe(1);
    expect(nodeText(shop, shop.pages[0].root)).toBeDefined();
  });

  it('تفاوت بصری شبکه‌ای: تصویر یکسان صفر و جابه‌جایی یک ناحیه فقط همان خانه را نشان می‌دهد', () => {
    const base = { width: 80, height: 80, rgba: new Uint8Array(80 * 80 * 4) };
    expect(gridDiff(base, base).meanDelta).toBe(0);
    const changed = { width: 80, height: 80, rgba: new Uint8Array(base.rgba) };
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 10; x += 1) {
        const i = (y * 80 + x) * 4;
        changed.rgba[i] = 255;
      }
    }
    const diff = gridDiff(base, changed, 24);
    expect(diff.worstTile?.col).toBe(0);
    expect(diff.worstTile?.row).toBe(0);
    expect(diff.ratioOver).toBeGreaterThan(0);
    expect(diff.ratioOver).toBeLessThan(1);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب صفحه/قالب، تغییر تکی متن یا حذف گره همیشه رانش قابل‌تشخیص می‌دهد', () => {
    const templates = [shop, buildReservationTemplate(), buildEducationTemplate()];
    const seen = new Set<string>();
    for (let i = 0; i < 512; i += 1) {
      const ir = templates[i % templates.length];
      const pages = ir.pages.filter((p) => previewTree(ir, p.id).length > 0);
      const page = pages[i % pages.length];
      const tree = previewTree(ir, page.id);
      const idx = (i * 37) % tree.length;
      const target = tree[idx];
      seen.add(`${ir.app.packageId}:${page.id}`);
      if (i % 3 === 0) {
        const report = compareParity(ir, xmlFor(tree), page.id);
        expect(report.passed, `seed=${i}`).toBe(true);
        expect(report.textCompared, `seed=${i}`).toBe(tree.length);
      } else if (i % 3 === 1) {
        const report = compareParity(ir, xmlFor(tree.filter((n) => n.id !== target.id)), page.id);
        expect(report.passed, `seed=${i}`).toBe(false);
        expect(report.drift.some((d) => d.nodeId === target.id && d.pageId === page.id), `seed=${i}`).toBe(true);
      } else {
        const report = compareParity(ir, xmlFor(tree, { [`text:${target.id}`]: `عوض‌شده ${i}` }), page.id);
        expect(report.passed, `seed=${i}`).toBe(false);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });

  it('ویژگی‌محور: ۵۱۲ تصویر مصنوعی با تغییر محدود همیشه در آستانه درست می‌ماند', () => {
    for (let i = 0; i < 512; i += 1) {
      const w = 16 + (i % 17);
      const h = 16 + ((i * 7) % 17);
      const a = new Uint8Array(w * h * 4);
      const b = new Uint8Array(w * h * 4);
      for (let p = 0; p < w * h; p += 1) {
        a[p * 4] = (i + p) % 255;
        b[p * 4] = (i + p) % 255;
        a[p * 4 + 1] = (i * 3 + p) % 255;
        b[p * 4 + 1] = (i * 3 + p) % 255;
        a[p * 4 + 2] = 40;
        b[p * 4 + 2] = 40;
        a[p * 4 + 3] = 255;
        b[p * 4 + 3] = 255;
      }
      const same = gridDiff({ width: w, height: h, rgba: a }, { width: w, height: h, rgba: b });
      expect(same.meanDelta, `seed=${i}`).toBe(0);
      b[0] = (b[0] + 100) % 255;
      b[1] = (b[1] + 100) % 255;
      b[2] = (b[2] + 100) % 255;
      const different = gridDiff({ width: w, height: h, rgba: a }, { width: w, height: h, rgba: b }, 24);
      expect(different.meanDelta, `seed=${i}`).toBeGreaterThanOrEqual(0);
      expect(different.maxTileDelta, `seed=${i}`).toBeGreaterThan(0);
    }
  });
});
