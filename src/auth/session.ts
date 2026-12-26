// حساب، احراز هویت و نشست امن (مرحله ۱۹)
import type { DataTable, Json, ProjectIr } from '../ir/types';

export interface Session {
  token: string;
  userId: string;
  method: 'phone' | 'email' | 'guest';
  identifier: string;
  createdAtMs: number;
  expiresAtMs: number;
  verified: boolean;
}

export interface AuthError {
  code: string;
  message: string;
}

export function normalizePhone(raw: string): string | null {
  const latin = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\s-]/g, '');
  const match = latin.match(/^(?:\+98|0098|98|0)?(9\d{9})$/);
  return match ? `0${match[1]}` : null;
}

export function normalizeEmail(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean) ? clean : null;
}

function fakeToken(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const text = `${seed}:${Date.now()}:${Math.random()}`;
  for (let i = 0; i < text.length; i += 1) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b) + i) >>> 0;
  }
  return `and_${h1.toString(36)}${h2.toString(36)}`;
}

export interface VaultLike {
  set(key: string, value: string): void;
  get(key: string): string | null;
  delete(key: string): void;
}

export class MemoryVault implements VaultLike {
  private map = new Map<string, string>();
  set(key: string, value: string): void {
    this.map.set(key, value);
  }
  get(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  delete(key: string): void {
    this.map.delete(key);
  }
}

export function maskToken(token: string): string {
  return `••••${token.slice(-4)}`;
}

/** ورود با موبایل/ایمیل/مهمان. توکن فقط در گاوصندوق امن می‌ماند و در IR نوشته نمی‌شود. */
export function createSession(
  ir: ProjectIr,
  method: Session['method'],
  identifierRaw: string,
  vault: VaultLike,
  options: { now?: number; verified?: boolean } = {},
): { ok: true; session: Session; masked: string; storedInVault: true } | { ok: false; error: AuthError } {
  const auth = ir.auth;
  if (!auth || !auth.enabled) return { ok: false, error: { code: 'auth.disabled', message: 'ورود در این برنامه روشن نیست.' } };
  if (!auth.methods.includes(method)) return { ok: false, error: { code: 'auth.method', message: 'این روش ورود در برنامه فعال نیست.' } };
  let identifier = '';
  let userId = '';
  if (method === 'phone') {
    const p = normalizePhone(identifierRaw);
    if (!p) return { ok: false, error: { code: 'auth.phone', message: 'شماره موبایل را درست بنویس؛ مثل ۰۹۱۲۳۴۵۶۷۸۹.' } };
    identifier = p;
    userId = `u_${p}`;
  } else if (method === 'email') {
    const e = normalizeEmail(identifierRaw);
    if (!e) return { ok: false, error: { code: 'auth.email', message: 'ایمیل درست نیست؛ نمونه: name@example.com' } };
    identifier = e;
    userId = `u_${e}`;
  } else {
    identifier = `guest_${Math.random().toString(36).slice(2, 8)}`;
    userId = identifier;
  }
  const now = options.now ?? Date.now();
  const token = fakeToken(`${identifier}:${method}`);
  const session: Session = {
    token,
    userId,
    method,
    identifier,
    createdAtMs: now,
    expiresAtMs: now + auth.sessionTtlMins * 60 * 1000,
    verified: method === 'guest' ? true : Boolean(options.verified),
  };
  vault.set(`session:${userId}`, JSON.stringify(session));
  return { ok: true, session, masked: maskToken(token), storedInVault: true };
}

export function isSessionValid(session: Session | null, now = Date.now()): boolean {
  return Boolean(session && session.token && session.expiresAtMs > now);
}

export function restoreSession(userId: string, vault: VaultLike, now = Date.now()): Session | null {
  const raw = vault.get(`session:${userId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    return isSessionValid(parsed, now) ? parsed : null;
  } catch {
    return null;
  }
}

export function refreshSession(session: Session, ir: ProjectIr, vault: VaultLike, now = Date.now()): Session | null {
  if (!isSessionValid(session, now) || !ir.auth) return null;
  const next: Session = { ...session, expiresAtMs: now + ir.auth.sessionTtlMins * 60 * 1000 };
  vault.set(`session:${session.userId}`, JSON.stringify(next));
  return next;
}

export function logout(userId: string, vault: VaultLike): void {
  vault.delete(`session:${userId}`);
}

/** جداسازی داده‌ی هر کاربر: فقط ردیف‌های مالک درخواست‌کننده برگردانده می‌شوند. */
export function rowsForUser(table: DataTable, userId: string, ownerColumn?: string): Record<string, Json>[] {
  const col = ownerColumn ?? 'userId';
  if (!table.columns.some((c) => c.name === col)) return [];
  return table.rows.filter((row) => row[col] === userId);
}

/** نوشتن ردیف با مهر مالک؛ کاربر نمی‌تواند ردیف کاربر دیگری را عوض کند. */
export function writeRowForUser(
  table: DataTable,
  userId: string,
  row: Record<string, Json>,
  ownerColumn?: string,
): { ok: true; rows: Record<string, Json>[] } | { ok: false; error: AuthError } {
  const col = ownerColumn ?? 'userId';
  if (!table.columns.some((c) => c.name === col)) {
    return { ok: false, error: { code: 'auth.noOwnerColumn', message: 'جدول ستون مالک ندارد؛ جداسازی داده ممکن نیست.' } };
  }
  const existing = table.rows.find((r) => r.id === row.id);
  if (existing && existing[col] !== userId) {
    return { ok: false, error: { code: 'auth.forbidden', message: 'این ردیف مال کاربر دیگری است.' } };
  }
  const stored = { ...row, [col]: userId };
  const next = table.rows.filter((r) => r.id !== row.id);
  next.push(stored);
  return { ok: true, rows: next };
}
