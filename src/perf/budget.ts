// بودجه‌ی پرفورمنس سیستم و گوشی ضعیف (مرحله ۴۵)
import type { Json, ProjectIr } from '../ir/types';
import { walkNodes } from '../templates/helpers';

export interface PerfBudget {
  maxNodes: number;
  maxRowsPerTable: number;
  maxPreviewWindow: number;
  maxIrBytes: number;
  maxStartupMs: number;
  maxFrameMs: number;
}

export const WEAK_DEVICE_BUDGET: PerfBudget = {
  maxNodes: 2000,
  maxRowsPerTable: 5000,
  maxPreviewWindow: 200,
  maxIrBytes: 2_000_000,
  maxStartupMs: 3500,
  maxFrameMs: 16,
};

export interface PerfMeasurement {
  pages: number;
  nodes: number;
  tables: number;
  rows: number;
  maxRowsInTable: number;
  strings: number;
  irBytes: number;
  previewWindow: number;
  estimatedStartupMs: number;
  frameBudgetMs: number;
  weakMode: boolean;
}

export interface PerfReport {
  measurement: PerfMeasurement;
  violations: string[];
  passed: boolean;
  summary: string;
}

function countRows(ir: ProjectIr): { tables: number; rows: number; maxRowsInTable: number } {
  let rows = 0;
  let maxRowsInTable = 0;
  for (const t of ir.data.tables) {
    rows += t.rows.length;
    maxRowsInTable = Math.max(maxRowsInTable, t.rows.length);
  }
  return { tables: ir.data.tables.length, rows, maxRowsInTable };
}

export function measureIr(ir: ProjectIr, budget: PerfBudget = WEAK_DEVICE_BUDGET): PerfMeasurement {
  const nodes = ir.pages.reduce((sum, p) => sum + walkNodes(p.root).length, 0);
  const rowStats = countRows(ir);
  const locale = ir.i18n.defaultLocale;
  const strings = Object.keys(ir.i18n.strings[locale] ?? {}).length;
  const irBytes = new TextEncoder().encode(JSON.stringify(ir)).length;
  // برآورد محافظه‌کارانه بر اساس مدت اندازه‌گیری‌شده روی مرجع ضعیف
  const estimatedStartupMs = Math.round(280 + nodes * 0.9 + rowStats.rows * 0.18 + irBytes / 9000);
  const weakMode = rowStats.maxRowsInTable > budget.maxPreviewWindow || nodes > 600;
  const previewWindow = Math.min(Math.max(20, budget.maxPreviewWindow), Math.max(20, rowStats.maxRowsInTable || budget.maxPreviewWindow));
  return {
    pages: ir.pages.length,
    nodes,
    tables: rowStats.tables,
    rows: rowStats.rows,
    maxRowsInTable: rowStats.maxRowsInTable,
    strings,
    irBytes,
    previewWindow,
    estimatedStartupMs,
    frameBudgetMs: weakMode ? 33 : budget.maxFrameMs,
    weakMode,
  };
}

export function checkBudget(measurement: PerfMeasurement, budget: PerfBudget = WEAK_DEVICE_BUDGET): PerfReport {
  const violations: string[] = [];
  if (measurement.nodes > budget.maxNodes) violations.push(`تعداد اجزا ${measurement.nodes} از سقف ${budget.maxNodes} بیشتر است.`);
  if (measurement.maxRowsInTable > budget.maxRowsPerTable) {
    violations.push(`جدول ${measurement.maxRowsInTable} ردیف دارد؛ سقف ${budget.maxRowsPerTable} است.`);
  }
  if (measurement.irBytes > budget.maxIrBytes) violations.push(`حجم IR ${measurement.irBytes} بایت از سقف ${budget.maxIrBytes} بیشتر است.`);
  if (measurement.estimatedStartupMs > budget.maxStartupMs) {
    violations.push(`برآورد شروع ${measurement.estimatedStartupMs}ms از بودجه‌ی ${budget.maxStartupMs}ms بیشتر است.`);
  }
  return {
    measurement,
    violations,
    passed: violations.length === 0,
    summary:
      violations.length === 0
        ? `${measurement.nodes} جزء و ${measurement.rows} ردیف در بودجه‌ی گوشی ضعیف است؛ شروع تخمینی ${measurement.estimatedStartupMs}ms.`
        : `رگرسیون پرفورمنس: ${violations[0]}`,
  };
}

export function analyzePerf(ir: ProjectIr, budget: PerfBudget = WEAK_DEVICE_BUDGET): PerfReport {
  return checkBudget(measureIr(ir, budget), budget);
}

/** پنجره‌ی نمایش فهرست بزرگ: برای ردیف‌های زیاد فقط بخش قابل‌مشاهده رندر می‌شود. */
export function visibleRows<T>(rows: T[], limit: number | undefined, windowSize = WEAK_DEVICE_BUDGET.maxPreviewWindow): { rows: T[]; total: number; truncated: boolean } {
  const effective = limit !== undefined ? Math.min(Math.max(1, limit), windowSize) : windowSize;
  const visible = rows.slice(0, effective);
  return { rows: visible, total: rows.length, truncated: rows.length > visible.length };
}

/** ساده‌سازی خودکار انیمیشن روی گوشی ضعیف. */
export function motionBudget(weak: boolean, requestedMs: number): { durationMs: number; reduced: boolean } {
  if (weak) return { durationMs: Math.min(160, Math.max(0, requestedMs)), reduced: true };
  return { durationMs: Math.min(320, Math.max(0, requestedMs)), reduced: false };
}

export function heavyDataSummary(rows: Record<string, Json>[]): { count: number; fields: number; bytes: number } {
  const bytes = new TextEncoder().encode(JSON.stringify(rows)).length;
  const fields = rows[0] ? Object.keys(rows[0]).length : 0;
  return { count: rows.length, fields, bytes };
}
