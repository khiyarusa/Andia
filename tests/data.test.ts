// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  createTableSql,
  insertRowSql,
  parseCsvRows,
  planMigration,
  queryRows,
  sqliteType,
  validateTableSchema,
} from '../src/data/query';
import type { DataTable, ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
const products = () => base().data.tables.find((t) => t.name === 'products') as DataTable;

describe('داده، جدول و Room/SQLite (مرحله ۱۷)', () => {
  it('کوئری: جست‌وجو، فیلتر، مرتب‌سازی و صفحه‌بندی', () => {
    const t = products();
    const all = queryRows(t, { pageSize: 100 });
    expect(all.total).toBe(t.rows.length);
    const search = queryRows(t, { search: 'چای' });
    expect(search.total).toBeGreaterThanOrEqual(1);
    expect(search.rows.every((r) => JSON.stringify(r).includes('چای'))).toBe(true);
    const priced = queryRows(t, { sort: { column: 'price', dir: 'desc' }, pageSize: 2, page: 0 });
    expect(priced.rows[0].price as number).toBeGreaterThanOrEqual(priced.rows[1].price as number);
    expect(priced.pages).toBeGreaterThanOrEqual(2);
    const filtered = queryRows(t, { filters: [{ column: 'price', op: 'gte', value: 200000 }] });
    expect(filtered.rows.every((r) => (r.price as number) >= 200000)).toBe(true);
    expect(queryRows(t, { filters: [{ column: 'name', op: 'contains', value: 'عسل' }] }).total).toBeGreaterThanOrEqual(1);
    // ستون ناشناخته نادیده گرفته می‌شود و خطا نمی‌دهد
    expect(queryRows(t, { filters: [{ column: 'nope', op: 'eq', value: 1 }] }).total).toBe(t.rows.length);
    expect(queryRows(t, { page: 999 }).page).toBeLessThan(999);
  });

  it('اسکیما، SQL، مهاجرت با بکاپ و CSV فارسی', () => {
    const t = products();
    expect(validateTableSchema(t)).toEqual([]);
    const bad = structuredClone(t);
    bad.columns = bad.columns.filter((c) => c.name !== 'id');
    bad.name = 'Bad Name!';
    expect(validateTableSchema(bad).length).toBeGreaterThanOrEqual(2);
    expect(sqliteType(t.columns.find((c) => c.dataType === 'money')!)).toBe('INTEGER');
    const sql = createTableSql(t);
    expect(sql[0]).toContain('CREATE TABLE IF NOT EXISTS products');
    expect(sql[0]).toContain('id TEXT PRIMARY KEY NOT NULL');
    expect(sql.some((s) => s.includes('CREATE INDEX'))).toBe(true);
    expect(insertRowSql(t, { id: 'x1', name: "عسل 'ویژه'", price: 120000, active: true })).toContain("'عسل ''ویژه'''");
    const mig = planMigration(t, 2, ['افزودن ستون موجودی']);
    expect(mig.version).toBe(2);
    expect(mig.backupName).toContain('products_v');
    expect(mig.sql).toHaveLength(1);
    expect(() => planMigration(t, 1, ['x'])).toThrow();
    expect(() => planMigration(t, 2, [])).toThrow();
    const csv = 'id,name,price\np1,چای سبز,۱۲۰۰۰۰\np2,عسل,۳۲۰۰۰۰\nbad,بدون قیمت,abc\n';
    const parsed = parseCsvRows(csv, t);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].price).toBe(120000);
    expect(parsed.errors.length).toBe(1);
    expect(parseCsvRows('id,name', t).errors.length).toBe(1);
  });

  it('قرارداد: فرمان‌های جدول، ردیف و مهاجرت با Undo و خطاهای ساخت‌یافته', () => {
    const bus = new CommandBus(base());
    const t = products();
    const apply = (commands: any[], confirmed = true) =>
      bus.applyTransaction({ title: 'داده', actor: 'human', commands }, { confirmed });
    apply([
      { type: 'tableRowSet', tableId: t.id, row: { id: 'prod_new', name: 'زعفران تازه', price: 500000 } },
      { type: 'tableMigrationSet', tableId: t.id, version: 2, steps: ['افزودن ستون توضیح'] },
    ]);
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.data.tables.find((x) => x.id === t.id)!.rows.some((r) => r.id === 'prod_new')).toBe(true);
    expect(bus.state.data.tables.find((x) => x.id === t.id)!.migration.version).toBe(2);
    expect(() => apply([{ type: 'tableRowRemove', tableId: t.id, rowId: 'nope' }])).toThrow();
    expect(() => apply([{ type: 'tableMigrationSet', tableId: t.id, version: 2, steps: ['x'] }])).toThrow();
    expect(() => apply([{ type: 'tableRowSet', tableId: t.id, row: { id: 'badtype', name: 'x', price: 'free' } }])).toThrow();
    expect(() => apply([{ type: 'tableRemove', id: 'nope' }])).toThrow();
    // جدول تازه
    const newTable: DataTable = {
      id: 'tbl_notes',
      name: 'notes',
      displayName: 'یادداشت‌ها',
      columns: [
        { id: 'c_id', name: 'id', dataType: 'text', displayName: 'شناسه' },
        { id: 'c_text', name: 'text', dataType: 'text', displayName: 'متن' },
      ],
      rows: [{ id: 'n1', text: 'اولین یادداشت' }],
      migration: { version: 1, steps: [] },
    };
    apply([
      { type: 'tableSet', table: newTable },
      { type: 'tableRowSet', tableId: 'tbl_notes', row: { id: 'n2', text: 'دوم' } },
    ]);
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.data.tables.find((x) => x.id === 'tbl_notes')!.rows).toHaveLength(2);
    apply([{ type: 'tableRemove', id: 'tbl_notes' }]);
    expect(bus.state.data.tables.some((x) => x.id === 'tbl_notes')).toBe(false);
  });

  it('ویژگی‌محور: ۵۱۲ حالت کوئری و اسکیما', () => {
    const t = products();
    const ops = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains'] as const;
    for (let i = 0; i < 512; i += 1) {
      const spec = {
        filters: i % 3 === 0 ? [{ column: 'price', op: ops[i % ops.length], value: i * 1000 }] : [],
        sort: i % 2 === 0 ? { column: i % 4 === 0 ? 'price' : 'name', dir: (i % 3 === 0 ? 'desc' : 'asc') as 'asc' | 'desc' } : undefined,
        page: i % 5,
        pageSize: 1 + (i % 4),
        search: i % 7 === 0 ? 'چای' : undefined,
      };
      const res = queryRows(t, spec as any);
      expect(res.page).toBeGreaterThanOrEqual(0);
      expect(res.page).toBeLessThan(res.pages);
      expect(res.rows.length).toBeLessThanOrEqual(res.pageSize);
      expect(validateTableSchema(t)).toEqual([]);
    }
  });
});
