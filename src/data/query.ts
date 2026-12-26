// داده: اسکیما، جدول، کوئری، مهاجرت و وارد کردن داده (مرحله ۱۷)
import type { DataColumn, DataTable, Json } from '../ir/types';

export type FilterOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains';

export interface QuerySpec {
  search?: string;
  filters?: { column: string; op: FilterOp; value: Json }[];
  sort?: { column: string; dir: 'asc' | 'desc' };
  page?: number;
  pageSize?: number;
}

export interface QueryResult {
  rows: Record<string, Json>[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

function compareValues(a: Json | undefined, b: Json | undefined): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), 'fa');
}

export function queryRows(table: DataTable, spec: QuerySpec = {}): QueryResult {
  const columns = new Set(table.columns.map((c) => c.name));
  let rows = [...table.rows];
  const filters = (spec.filters ?? []).filter((f) => columns.has(f.column));
  for (const filter of filters) {
    rows = rows.filter((row) => {
      const val = row[filter.column];
      switch (filter.op) {
        case 'eq':
          return val === filter.value;
        case 'neq':
          return val !== filter.value;
        case 'gt':
          return compareValues(val, filter.value) > 0;
        case 'gte':
          return compareValues(val, filter.value) >= 0;
        case 'lt':
          return compareValues(val, filter.value) < 0;
        case 'lte':
          return compareValues(val, filter.value) <= 0;
        case 'contains':
          return String(val ?? '').toLowerCase().includes(String(filter.value ?? '').toLowerCase());
        default:
          return true;
      }
    });
  }
  const search = spec.search?.trim().toLowerCase();
  if (search) {
    rows = rows.filter((row) =>
      Object.keys(row).some((key) => {
        if (!columns.has(key)) return false;
        const val = row[key];
        if (typeof val === 'string' || typeof val === 'number') return String(val).toLowerCase().includes(search);
        return false;
      }),
    );
  }
  if (spec.sort && columns.has(spec.sort.column)) {
    const { column, dir } = spec.sort;
    rows.sort((a, b) => (dir === 'desc' ? -1 : 1) * compareValues(a[column], b[column]));
  }
  const pageSize = Math.max(1, Math.floor(spec.pageSize ?? 10));
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(0, Math.floor(spec.page ?? 0)), pages - 1);
  const start = page * pageSize;
  return { rows: rows.slice(start, start + pageSize), total: rows.length, page, pageSize, pages };
}

/** اعتبارسنجی اسکیمای جدول پیش از ذخیره. */
export function validateTableSchema(table: DataTable): string[] {
  const errors: string[] = [];
  if (!/^[a-z][a-z0-9_]*$/.test(table.name)) errors.push('نام جدول باید با حرف لاتین کوچک شروع شود و فقط حرف، عدد و _ داشته باشد.');
  if (!table.id.trim()) errors.push('شناسه‌ی جدول خالی است.');
  const names = new Set<string>();
  for (const col of table.columns) {
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(col.name)) errors.push(`نام ستون «${col.name}» معتبر نیست.`);
    if (names.has(col.name)) errors.push(`ستون «${col.name}» تکراری است.`);
    names.add(col.name);
    if (!['text', 'number', 'money', 'date', 'bool', 'image', 'select', 'relation'].includes(col.dataType)) {
      errors.push(`نوع ستون «${col.name}» پشتیبانی نمی‌شود.`);
    }
    if (col.dataType === 'relation' && !col.relationTableId) errors.push(`ستون رابطه‌ای «${col.name}» جدول مقصد ندارد.`);
  }
  if (!names.has('id')) errors.push('هر جدول به ستون id نیاز دارد.');
  if (!Number.isInteger(table.migration.version) || table.migration.version < 1) errors.push('نسخه‌ی مهاجرت باید عدد صحیح مثبت باشد.');
  return errors;
}

/** تولید SQL مهاجرت نسخه‌ی بعد با بکاپ اجباری قبل از اجرا. */
export function planMigration(table: DataTable, nextVersion: number, steps: string[]): {
  backupName: string;
  sql: string[];
  version: number;
} {
  if (!Number.isInteger(nextVersion) || nextVersion <= table.migration.version) {
    throw new Error('نسخه‌ی تازه باید از نسخه‌ی فعلی بزرگ‌تر باشد.');
  }
  if (!steps.length) throw new Error('مهاجرت به دست‌کم یک مرحله نیاز دارد.');
  return {
    backupName: `${table.name}_v${table.migration.version}.backup.json`,
    sql: [...table.migration.steps, ...steps].map((s) => `-- نسخه ${nextVersion}: ${s}`),
    version: nextVersion,
  };
}

/** تبدیل نوع ستون IR به نوع SQLite. */
export function sqliteType(col: DataColumn): string {
  switch (col.dataType) {
    case 'number':
    case 'money':
    case 'bool':
      return 'INTEGER';
    case 'relation':
      return 'TEXT';
    default:
      return 'TEXT';
  }
}

/** ساخت دستور CREATE TABLE و CREATE INDEX برای جدول IR. */
export function createTableSql(table: DataTable): string[] {
  const cols = table.columns.map((col) => {
    if (col.name === 'id') return 'id TEXT PRIMARY KEY NOT NULL';
    const notNull = col.dataType === 'bool' || col.dataType === 'relation' ? ' NOT NULL DEFAULT ' : '';
    const def = col.dataType === 'bool' ? '0' : col.dataType === 'relation' ? "''" : '';
    return `${col.name} ${sqliteType(col)}${notNull}${def}`;
  });
  const out = [`CREATE TABLE IF NOT EXISTS ${table.name} (${cols.join(', ')})`];
  for (const col of table.columns) {
    if (col.dataType === 'relation' && col.relationTableId) {
      out.push(`CREATE INDEX IF NOT EXISTS idx_${table.name}_${col.name} ON ${table.name}(${col.name})`);
    }
    if (col.dataType === 'money' || col.dataType === 'date') {
      out.push(`CREATE INDEX IF NOT EXISTS idx_${table.name}_${col.name} ON ${table.name}(${col.name})`);
    }
  }
  return out;
}

function sqlLiteral(v: Json | undefined): string {
  if (v === undefined || v === null) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
  if (typeof v === 'boolean') return v ? '1' : '0';
  return `'${String(v).replace(/'/g, "''")}'`;
}

export function insertRowSql(table: DataTable, row: Record<string, Json>): string {
  const cols = table.columns.map((c) => c.name).filter((n) => row[n] !== undefined);
  const vals = cols.map((n) => sqlLiteral(row[n]));
  return `INSERT OR REPLACE INTO ${table.name} (${cols.join(', ')}) VALUES (${vals.join(', ')})`;
}

/** وارد کردن ساده CSV با سرستون؛ ستون‌های ناشناخته نادیده گرفته می‌شوند و نوع‌ها تبدیل می‌شوند. */
export function parseCsvRows(csv: string, table: DataTable): { rows: Record<string, Json>[]; errors: string[] } {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const errors: string[] = [];
  if (lines.length < 2) return { rows: [], errors: ['فایل دست‌کم به یک سرستون و یک ردیف نیاز دارد.'] };
  const split = (line: string) => line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  const header = split(lines[0]);
  const rows: Record<string, Json>[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = split(lines[i]);
    const row: Record<string, Json> = {};
    let rowFailed = false;
    for (const col of table.columns) {
      const idx = header.indexOf(col.name);
      if (idx < 0) continue;
      const raw = cells[idx] ?? '';
      if (col.dataType === 'number' || col.dataType === 'money') {
        const num = Number(raw.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/,/g, ''));
        if (!Number.isFinite(num)) {
          errors.push(`ردیف ${i + 1}: ستون ${col.name} باید عدد باشد.`);
          rowFailed = true;
          continue;
        }
        row[col.name] = num;
      } else if (col.dataType === 'bool') {
        row[col.name] = /^(1|true|بله|yes)$/i.test(raw);
      } else if (raw) {
        row[col.name] = raw;
      }
    }
    if (!rowFailed) {
      if (row.id) rows.push(row);
      else errors.push(`ردیف ${i + 1}: ستون id خالی است.`);
    }
  }
  return { rows, errors };
}
