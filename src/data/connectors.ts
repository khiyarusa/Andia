// کانکتور API و حالت‌های شبکه (مرحله ۱۸)
import type { ApiConnector, DataTable, Json, ProjectIr } from '../ir/types';

export interface BuiltRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/** جای‌گذاری پارامترهای مسیر مثل {id} */
export function fillPath(path: string, params: Record<string, string | number> = {}): string {
  return path.replace(/\{([A-Za-z0-9_]+)\}/g, (_, key) => {
    const value = params[key];
    return value === undefined ? `{${key}}` : encodeURIComponent(String(value));
  });
}

export function joinUrl(base: string, path: string): string {
  const b = base.replace(/\/+$/, '');
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${b}${p}`;
}

/**
 * ساخت درخواست امن: توکن هرگز داخل IR نیست و از گاوصندوق با نام ارجاع خوانده می‌شود.
 * هدر Authorization مستقیم از IR رد می‌شود.
 */
export function buildRequest(
  connector: ApiConnector,
  options: { params?: Record<string, string | number>; query?: Record<string, string>; body?: Json; token?: string } = {},
): BuiltRequest {
  const headers: Record<string, string> = { Accept: 'application/json' };
  for (const [k, v] of Object.entries(connector.headers ?? {})) {
    if (/^authorization$/i.test(k)) throw new Error('هدر Authorization نباید مستقیم در IR باشد؛ از گاوصندوق استفاده کن.');
    headers[k] = v;
  }
  if (connector.vaultKey) {
    if (!options.token) throw new Error('توکن این کانکتور در گاوصندوق نیست؛ اول وصلش کن.');
    headers.Authorization = `Bearer ${options.token}`;
  }
  let url = joinUrl(connector.baseUrl, fillPath(connector.path, options.params));
  if (options.query && Object.keys(options.query).length) {
    const qs = Object.entries(options.query)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    if (qs) url += `?${qs}`;
  }
  const req: BuiltRequest = { url, method: connector.method, headers };
  if (options.body !== undefined && connector.method !== 'GET') {
    req.body = JSON.stringify(options.body);
    headers['Content-Type'] = 'application/json';
  }
  return req;
}

export function getByPath(value: Json | undefined, path: string | null | undefined): Json | undefined {
  if (!path) return value;
  let cur: Json | undefined = value;
  for (const part of path.split('.').filter(Boolean)) {
    if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
      cur = (cur as Record<string, Json>)[part];
    } else if (Array.isArray(cur) && /^\d+$/.test(part)) {
      cur = cur[Number(part)];
    } else {
      return undefined;
    }
  }
  return cur;
}

function toCellValue(value: Json | undefined, dataType: string): Json | undefined {
  if (value === undefined || value === null) return undefined;
  if (dataType === 'money' || dataType === 'number') {
    const n = typeof value === 'number' ? value : Number(String(value).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))));
    return Number.isFinite(n) ? n : undefined;
  }
  if (dataType === 'bool') return value === true || value === 'true' || value === 1;
  return typeof value === 'string' ? value : String(value);
}

/** نگاشت پاسخ API به ردیف‌های جدول IR با تبدیل نوع ستون‌ها. */
export function mapResponseToRows(
  connector: ApiConnector,
  response: Json,
  table: DataTable,
): { rows: Record<string, Json>[]; skipped: number } {
  const target = getByPath(response, connector.responsePath);
  const items = Array.isArray(target) ? target : target && typeof target === 'object' ? [target] : [];
  const rows: Record<string, Json>[] = [];
  let skipped = 0;
  items.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skipped += 1;
      return;
    }
    const source = item as Record<string, Json>;
    const row: Record<string, Json> = {};
    for (const col of table.columns) {
      const raw = source[col.name];
      if (col.name === 'id') {
        row.id = typeof raw === 'string' && raw ? raw : `${connector.id}_${index + 1}`;
        continue;
      }
      const val = toCellValue(raw, col.dataType);
      if (val !== undefined) row[col.name] = val;
    }
    rows.push(row);
  });
  return { rows, skipped };
}

export interface CacheEntry {
  key: string;
  value: Json;
  storedAtMs: number;
  ttlSecs: number;
  bytes: number;
}

export class ResponseCache {
  private entries = new Map<string, CacheEntry>();
  maxBytes: number;
  constructor(maxBytes = 512 * 1024) {
    this.maxBytes = maxBytes;
  }
  set(key: string, value: Json, ttlSecs: number, now = Date.now()): void {
    const entry: CacheEntry = {
      key,
      value: JSON.parse(JSON.stringify(value)),
      storedAtMs: now,
      ttlSecs,
      bytes: JSON.stringify(value).length,
    };
    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.totalBytes() > this.maxBytes && this.entries.size > 0) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
  get(key: string, now = Date.now()): Json | null {
    const e = this.entries.get(key);
    if (!e) return null;
    if (now - e.storedAtMs > e.ttlSecs * 1000) {
      this.entries.delete(key);
      return null;
    }
    return e.value;
  }
  totalBytes(): number {
    let sum = 0;
    for (const e of this.entries.values()) sum += e.bytes;
    return sum;
  }
  clear(): void {
    this.entries.clear();
  }
}

export interface QueuedWrite {
  id: string;
  connectorId: string;
  url: string;
  method: string;
  body?: Json;
  rowId?: string;
  attempts: number;
  createdAtMs: number;
  nextRetryAtMs: number;
  status: 'pending' | 'syncing' | 'done' | 'failed';
  error?: string;
}

/** صف نوشتن آفلاین با تلاش دوباره‌ی پله‌ای. */
export class OfflineQueue {
  items: QueuedWrite[] = [];
  private seq = 0;
  enqueue(input: { connectorId: string; url: string; method: string; body?: Json; rowId?: string }, now = Date.now()): QueuedWrite {
    this.seq += 1;
    const item: QueuedWrite = {
      id: `q_${this.seq}`,
      connectorId: input.connectorId,
      url: input.url,
      method: input.method,
      body: input.body,
      rowId: input.rowId,
      attempts: 0,
      createdAtMs: now,
      nextRetryAtMs: now,
      status: 'pending',
    };
    this.items.push(item);
    return item;
  }
  due(now = Date.now()): QueuedWrite[] {
    return this.items.filter((i) => i.status === 'pending' && i.nextRetryAtMs <= now);
  }
  markDone(id: string): void {
    const item = this.items.find((i) => i.id === id);
    if (item) item.status = 'done';
  }
  /** خطای شبکه/سرور: تلاش دوباره با تأخیر پله‌ای؛ خطای ۴xx قطعی شکست است. */
  markFailed(id: string, error: string, now = Date.now(), maxAttempts = 6): QueuedWrite | null {
    const item = this.items.find((i) => i.id === id);
    if (!item) return null;
    item.attempts += 1;
    item.error = error;
    if (item.attempts >= maxAttempts) {
      item.status = 'failed';
    } else {
      item.status = 'pending';
      item.nextRetryAtMs = now + Math.min(300000, 1000 * 2 ** item.attempts);
    }
    return item;
  }
  pendingCount(): number {
    return this.items.filter((i) => i.status === 'pending' || i.status === 'syncing').length;
  }
}

export interface ConflictResult {
  winner: 'server' | 'client' | 'merged';
  row: Record<string, Json>;
  reason: string;
}

/** حل تعارض نوشتن آفلاین بر اساس قانون کانکتور. */
export function resolveConflict(
  policy: string,
  local: Record<string, Json>,
  server: Record<string, Json>,
  localUpdatedAt: number,
  serverUpdatedAt: number,
): ConflictResult {
  if (policy === 'clientWins') return { winner: 'client', row: { ...local }, reason: 'نسخه‌ی کاربر روی سرور می‌نشیند.' };
  if (policy === 'latest') {
    if (localUpdatedAt >= serverUpdatedAt) return { winner: 'client', row: { ...local }, reason: 'تغییر تازه‌تر کاربر نگه داشته می‌شود.' };
    return { winner: 'server', row: { ...server }, reason: 'تغییر تازه‌تر سرور نگه داشته می‌شود.' };
  }
  return { winner: 'server', row: { ...server }, reason: 'نسخه‌ی سرور مرجع است و تغییر کاربر در صف بررسی می‌ماند.' };
}

export function connectorTargetTable(ir: ProjectIr, connector: ApiConnector): DataTable | null {
  return ir.data.tables.find((t) => t.id === connector.tableId) ?? null;
}

export function networkStateForError(status?: number): { state: 'offline' | 'error' | 'ok'; message: string } {
  if (status === undefined) return { state: 'offline', message: 'اینترنت قطع است؛ درخواست در صف می‌ماند و بعد فرستاده می‌شود.' };
  if (status >= 200 && status < 300) return { state: 'ok', message: 'پاسخ سالم آمد.' };
  if (status === 401 || status === 403) return { state: 'error', message: 'دسترسی رد شد؛ توکن یا اجازه‌ی سرویس را بررسی کن.' };
  if (status === 404) return { state: 'error', message: 'نشانی پیدا نشد؛ مسیر درخواست را بررسی کن.' };
  if (status >= 500) return { state: 'error', message: 'سرور فعلاً جواب نمی‌دهد؛ کمی بعد دوباره تلاش کن.' };
  return { state: 'error', message: 'درخواست قبول نشد؛ ورودی‌ها را بررسی کن.' };
}
