// @vitest-environment node
import { describe, expect, it } from 'vitest';
import shopJson from '../src/generated/shop-template.json';
import type { DataTable, Json, Node, Page, ProjectIr } from '../src/ir/types';
import {
  WEAK_DEVICE_BUDGET,
  analyzePerf,
  checkBudget,
  heavyDataSummary,
  measureIr,
  motionBudget,
  visibleRows,
} from '../src/perf/budget';

const shop = shopJson as unknown as ProjectIr;

function heavyIr(nodes: number, rows: number): ProjectIr {
  const children: Node[] = [];
  for (let i = 0; i < nodes; i += 1) {
    children.push({ id: `n_${i}`, type: 'Text', name: null, props: { text: `متن سنگین ${i}` }, children: [], events: {} });
  }
  const root: Node = { id: 'root_heavy', type: 'Column', name: null, props: {}, children, events: {} };
  const page: Page = { id: 'page_heavy', route: '/heavy', title: 'سنگین', state: [], root };
  const tableRows: Record<string, Json>[] = [];
  for (let i = 0; i < rows; i += 1) {
    tableRows.push({ id: `r_${i}`, title: `ردیف ${i}`, amount: i * 1000 });
  }
  const table: DataTable = {
    id: 't_heavy',
    name: 'heavy',
    displayName: 'سنگین',
    columns: [
      { id: 'c_id', name: 'id', dataType: 'text', displayName: 'شناسه', relationTableId: null },
      { id: 'c_title', name: 'title', dataType: 'text', displayName: 'عنوان', relationTableId: null },
      { id: 'c_amount', name: 'amount', dataType: 'number', displayName: 'مبلغ', relationTableId: null },
    ],
    rows: tableRows,
    migration: { version: 1, steps: [] },
  };
  return { ...shop, pages: [page], data: { tables: [table] }, navigation: { ...shop.navigation, startPageId: 'page_heavy' } };
}

describe('بودجه‌ی پرفورمنس سیستم و گوشی ضعیف (مرحله ۴۵)', () => {
  it('قرارداد: پروژه‌ی فروشگاه در بودجه است و پنجره‌ی فهرست هزارتایی به ۲۰۰ ردیف محدود می‌شود', () => {
    const report = analyzePerf(shop);
    expect(report.passed).toBe(true);
    expect(report.measurement.nodes).toBeGreaterThan(20);
    expect(report.measurement.irBytes).toBeLessThan(WEAK_DEVICE_BUDGET.maxIrBytes);
    const rows = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}` }));
    const windowed = visibleRows(rows, undefined);
    expect(windowed.rows).toHaveLength(200);
    expect(windowed.total).toBe(1000);
    expect(windowed.truncated).toBe(true);
    expect(visibleRows(rows, 25).rows).toHaveLength(25);
    expect(visibleRows(rows.slice(0, 10), undefined).truncated).toBe(false);
    expect(motionBudget(true, 300).durationMs).toBeLessThanOrEqual(160);
    expect(motionBudget(false, 300).reduced).toBe(false);
    expect(heavyDataSummary(rows).count).toBe(1000);
  });

  it('قرارداد ensure: پروژه‌ی هزارجزئی و هزارردیفی زیر سقف و سریع است؛ عبور از سقف شکست می‌دهد', () => {
    const start = performance.now();
    const heavy = heavyIr(1000, 1000);
    const measured = measureIr(heavy);
    const elapsed = performance.now() - start;
    expect(measured.nodes).toBe(1001);
    expect(measured.rows).toBe(1000);
    expect(measured.maxRowsInTable).toBe(1000);
    expect(measured.weakMode).toBe(true);
    expect(measured.previewWindow).toBe(WEAK_DEVICE_BUDGET.maxPreviewWindow);
    expect(elapsed).toBeLessThan(5000);
    expect(checkBudget(measured).passed).toBe(true);
    const tooBig = heavyIr(10, 6000);
    const fail = checkBudget(measureIr(tooBig));
    expect(fail.passed).toBe(false);
    expect(fail.violations[0]).toContain('۶۰۰۰'.replace('۶۰۰۰', '6000'));
    const tooManyNodes = checkBudget(measureIr(heavyIr(2500, 10)));
    expect(tooManyNodes.passed).toBe(false);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب جزء/ردیف/بودجه تصمیم و پنجره‌سازی درست است', () => {
    for (let i = 0; i < 512; i += 1) {
      const nodeCount = (i * 13) % 2200;
      const rowCount = (i * 97) % 6000;
      const m = measureIr(heavyIr(Math.min(nodeCount, 2000), rowCount));
      expect(m.nodes).toBe(Math.min(nodeCount, 2000) + 1);
      expect(m.rows).toBe(rowCount);
      const budget = { ...WEAK_DEVICE_BUDGET, maxNodes: 500 + (i % 4) * 500, maxRowsPerTable: 1000 + (i % 3) * 2000 };
      const report = checkBudget(m, budget);
      expect(report.passed, `seed=${i}`).toBe(m.nodes <= budget.maxNodes && m.maxRowsInTable <= budget.maxRowsPerTable && m.irBytes <= budget.maxIrBytes && m.estimatedStartupMs <= budget.maxStartupMs);
      const win = visibleRows(Array.from({ length: rowCount % 500 }, (_, k) => k), undefined, 50 + (i % 200));
      expect(win.rows.length, `seed=${i}`).toBeLessThanOrEqual(50 + (i % 200));
      expect(win.truncated, `seed=${i}`).toBe((rowCount % 500) > win.rows.length);
    }
  });
});
