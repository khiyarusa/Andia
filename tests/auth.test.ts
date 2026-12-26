// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  MemoryVault,
  createSession,
  isSessionValid,
  logout,
  maskToken,
  normalizeEmail,
  normalizePhone,
  refreshSession,
  restoreSession,
  rowsForUser,
  writeRowForUser,
} from '../src/auth/session';
import type { AuthModel, DataTable, ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
const authModel = (over: Partial<AuthModel> = {}): AuthModel => ({
  enabled: true,
  methods: ['phone', 'email', 'guest'],
  sessionTtlMins: 60,
  requireVerified: false,
  userIdColumn: 'userId',
  ...over,
});

function withAuth(over: Partial<AuthModel> = {}) {
  const bus = new CommandBus(base());
  bus.applyTransaction({ title: 'ورود', actor: 'human', commands: [{ type: 'authSet', auth: authModel(over) }] }, { confirmed: true });
  return bus;
}

describe('حساب، احراز هویت و نشست (مرحله ۱۹)', () => {
  it('قرارداد: تنظیم ورود از Command Bus و اعتبارسنجی', () => {
    const bus = withAuth();
    expect(bus.state.auth?.enabled).toBe(true);
    expect(validateIr(bus.state)).toEqual([]);
    const bad = (auth: any) => () => bus.applyTransaction({ title: 'بد', actor: 'human', commands: [{ type: 'authSet', auth }] }, { confirmed: true });
    expect(bad(authModel({ methods: [] }))).toThrow();
    expect(bad(authModel({ methods: ['phone', 'phone'] }))).toThrow();
    expect(bad(authModel({ methods: ['sms'] }))).toThrow();
    expect(bad(authModel({ sessionTtlMins: 1 }))).toThrow();
    expect(bad(authModel({ sessionTtlMins: 50000 }))).toThrow();
    expect(bad(authModel({ userIdColumn: '1bad' }))).toThrow();
    expect(bus.state.auth?.sessionTtlMins).toBe(60);
  });

  it('ورود موبایل/ایمیل/مهمان، ماسک توکن، انقضا، تازه‌سازی و خروج', () => {
    const bus = withAuth();
    const vault = new MemoryVault();
    expect(normalizePhone('۰۹۱۲ ۳۴۵ ۶۷۸۹')).toBe('09123456789');
    expect(normalizePhone('+989121234567')).toBe('09121234567');
    expect(normalizePhone('1234')).toBeNull();
    expect(normalizeEmail(' User@Example.COM ')).toBe('user@example.com');
    expect(normalizeEmail('bad')).toBeNull();

    const phone = createSession(bus.state, 'phone', '۰۹۱۲۳۴۵۶۷۸۹', vault, { now: 1000 });
    expect(phone.ok).toBe(true);
    if (!phone.ok) throw new Error('login failed');
    expect(phone.masked).toBe(maskToken(phone.session.token));
    expect(phone.masked).not.toContain(phone.session.token.slice(0, 5));
    expect(vault.get(`session:${phone.session.userId}`)).toContain(phone.session.token);
    expect(JSON.stringify(bus.state)).not.toContain(phone.session.token);
    expect(restoreSession(phone.session.userId, vault, 2000)?.userId).toBe('u_09123456789');
    expect(isSessionValid(phone.session, 1000 + 61 * 60 * 1000)).toBe(false);
    expect(restoreSession(phone.session.userId, vault, 1000 + 61 * 60 * 1000)).toBeNull();
    const refreshed = refreshSession(phone.session, bus.state, vault, 1000 + 30 * 60 * 1000);
    expect(refreshed && isSessionValid(refreshed, 1000 + 80 * 60 * 1000)).toBe(true);
    expect(refreshSession(phone.session, bus.state, vault, 1000 + 999 * 60 * 1000)).toBeNull();

    const email = createSession(bus.state, 'email', 'a@b.co', vault);
    expect(email.ok).toBe(true);
    const guest = createSession(bus.state, 'guest', '', vault);
    expect(guest.ok && guest.session.userId.startsWith('guest_')).toBe(true);
    const badLogin = createSession(bus.state, 'phone', '123', vault);
    expect(badLogin.ok).toBe(false);
    const off = withAuth({ methods: ['guest'] });
    expect(createSession(off.state, 'phone', '09123456789', vault).ok).toBe(false);
    const disabled = withAuth({ enabled: false });
    expect(createSession(disabled.state, 'guest', '', vault).ok).toBe(false);
    logout(phone.session.userId, vault);
    expect(restoreSession(phone.session.userId, vault)).toBeNull();
  });

  it('قرارداد: جداسازی داده‌ی هر کاربر و منع دست‌کاری ردیف دیگری', () => {
    const table: DataTable = {
      id: 't_orders',
      name: 'orders',
      displayName: 'سفارش‌ها',
      columns: [
        { id: 'c1', name: 'id', dataType: 'text', displayName: 'شناسه' },
        { id: 'c2', name: 'title', dataType: 'text', displayName: 'عنوان' },
        { id: 'c3', name: 'userId', dataType: 'text', displayName: 'کاربر' },
      ],
      rows: [
        { id: 'o1', title: 'سفارش الف', userId: 'u_a' },
        { id: 'o2', title: 'سفارش ب', userId: 'u_b' },
        { id: 'o3', title: 'سفارش الف۲', userId: 'u_a' },
      ],
      migration: { version: 1, steps: [] },
    };
    expect(rowsForUser(table, 'u_a').map((r) => r.id)).toEqual(['o1', 'o3']);
    expect(rowsForUser(table, 'u_c')).toEqual([]);
    const created = writeRowForUser(table, 'u_a', { id: 'o4', title: 'تازه' });
    expect(created.ok).toBe(true);
    const stolen = writeRowForUser(table, 'u_a', { id: 'o2', title: 'دست‌کاری' });
    expect(stolen.ok).toBe(false);
    const noOwner: DataTable = { ...table, columns: table.columns.filter((c) => c.name !== 'userId') };
    expect(rowsForUser(noOwner, 'u_a')).toEqual([]);
    expect(writeRowForUser(noOwner, 'u_a', { id: 'x' }).ok).toBe(false);
  });

  it('ویژگی‌محور: ۵۱۲ ورود تصادفی و جداسازی کاربر', () => {
    const bus = withAuth();
    const vault = new MemoryVault();
    for (let i = 0; i < 512; i += 1) {
      const method = (['phone', 'email', 'guest'] as const)[i % 3];
      const id = method === 'phone' ? `0912${String(1000000 + i).slice(-7)}` : method === 'email' ? `u${i}@example.com` : '';
      const res = createSession(bus.state, method, id, vault, { now: 1000 + i });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(isSessionValid(res.session, 1000 + i + 59 * 60 * 1000)).toBe(true);
        expect(isSessionValid(res.session, 1000 + i + 61 * 60 * 1000)).toBe(false);
        expect(maskToken(res.session.token)).toMatch(/^••••/);
      }
    }
  });
});
