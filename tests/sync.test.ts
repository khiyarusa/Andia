// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { OfflineSync, isCacheHealthy, type SyncTransportResult } from '../src/sync/sync';

function makeSync() {
  return new OfflineSync(2048);
}

describe('آفلاین، همگام‌سازی و تعارض (مرحله ۵۳)', () => {
  it('قرارداد: صف آفلاین می‌ماند، با وصل شدن پله‌ای تلاش می‌کند و خطای قطعی شکست می‌خورد', () => {
    const sync = makeSync();
    sync.setNetwork('offline');
    const a = sync.enqueue({ connectorId: 'api_products', rowId: 'p1', method: 'POST', url: '/products', body: { id: 'p1', name: 'چای' } }, 1000);
    expect(sync.status().status).toBe('offline');
    expect(sync.status().queued).toBe(1);
    let calls = 0;
    const offlineResult = sync.sync(1000, () => {
      calls += 1;
      return { ok: true };
    });
    expect(calls).toBe(0);
    expect(offlineResult.sent).toBe(0);
    expect(a.status).toBe('queued');

    sync.setNetwork('online');
    const retry = sync.sync(1000, () => ({ ok: false, error: 'قطعی موقت' }));
    expect(retry.sent).toBe(1);
    expect(a.attempts).toBe(1);
    expect(a.status).toBe('queued');
    expect(a.nextAttemptAtMs).toBeGreaterThan(1000);
    expect(sync.due(1500)).toHaveLength(0);
    expect(sync.due(3500)).toHaveLength(1);

    const second = sync.sync(3500, () => (calls += 1) >= 2 ? { ok: true } : { ok: true });
    expect(second.synced).toBe(1);
    expect(a.status).toBe('synced');
    expect(sync.status().status).toBe('synced');

    const b = sync.enqueue({ connectorId: 'api_products', method: 'PUT', url: '/products/p1', body: { id: 'p1' } }, 4000);
    const permanent = sync.sync(4000, () => ({ ok: false, error: '۴۰۱', permanent: true }));
    expect(permanent.failed).toBe(1);
    expect(b.status).toBe('failed');
    expect(sync.status().status).toBe('failed');
  });

  it('قرارداد: تعارض پنهان نیست، هر دو نسخه می‌مانند و تعارض دستی با انتخاب کاربر حل می‌شود', () => {
    const sync = makeSync();
    const local = { id: 'p1', name: 'چای محلی', price: 200000 };
    const server = { id: 'p1', name: 'چای سرور', price: 185000 };
    const w = sync.enqueue(
      { connectorId: 'api_products', rowId: 'p1', method: 'PUT', url: '/products/p1', body: local, localUpdatedAt: 2000, policy: 'latest' },
      1000,
    );
    const res = sync.sync(1000, () => ({ ok: true, conflict: true, serverRow: server, serverUpdatedAt: 1500 }));
    expect(res.conflicts).toBe(1);
    expect(w.status).toBe('synced');
    const c = sync.conflicts[0];
    expect(c.resolved).toBe(true);
    expect(c.winner).toBe('local');
    expect(c.chosenRow).toEqual(local);
    expect(c.backupRow).toEqual(server);
    expect(c.message).toContain('پشتیبان');
    expect(sync.status().status).toBe('synced');

    const manual = sync.enqueue(
      { connectorId: 'api_products', rowId: 'p2', method: 'PUT', url: '/products/p2', body: { ...local, id: 'p2' }, localUpdatedAt: 1000, policy: 'manual' },
      2000,
    );
    const mres = sync.sync(2000, () => ({ ok: true, conflict: true, serverRow: { ...server, id: 'p2' }, serverUpdatedAt: 3000 }));
    expect(mres.conflicts).toBe(1);
    expect(manual.status).toBe('conflict');
    expect(sync.status().status).toBe('conflict');
    expect(sync.status().openConflicts).toBe(1);
    const open = sync.conflicts[1];
    expect(open.resolved).toBe(false);
    expect(open.local.id).toBe('p2');
    expect(open.server.id).toBe('p2');
    const merged = sync.resolveManual(open.id, 'merged', { id: 'p2', name: 'ترکیب هر دو', price: 190000 });
    expect(merged.resolved).toBe(true);
    expect(merged.winner).toBe('merged');
    expect(merged.backupRow).toEqual(open.server);
    expect(manual.status).toBe('synced');
    expect(sync.status().status).toBe('synced');
    expect(() => sync.resolveManual(open.id, 'local')).toThrow();
    expect(() => sync.resolveManual('missing', 'local')).toThrow();
  });

  it('قرارداد: کش خواندن انقضا دارد و حجم گوشی ضعیف را پر نمی‌کند', () => {
    const sync = makeSync();
    sync.cacheSet('k1', { text: 'x'.repeat(500) }, 10, 1000);
    expect(sync.cacheGet('k1', 5000)).toEqual({ text: 'x'.repeat(500) });
    expect(sync.cacheGet('k1', 12000)).toBeNull();
    for (let i = 0; i < 40; i += 1) sync.cacheSet(`k_${i}`, { text: 'داده'.repeat(120) }, 100, 1000);
    expect(sync.status().cacheBytes).toBeLessThanOrEqual(2048);
    expect(isCacheHealthy(sync)).toBe(true);
    sync.cache.clear();
    expect(sync.status().cacheBytes).toBe(0);
  });

  it('ویژگی‌محور: ۵۱۲ دنباله‌ی قطع/وصل و تعارض و تلاش دوباره بی‌گم‌شدن داده است', () => {
    const policies = ['serverWins', 'clientWins', 'latest', 'manual'] as const;
    for (let i = 0; i < 512; i += 1) {
      const sync = makeSync();
      const policy = policies[i % policies.length];
      const localRow = { id: `r${i}`, name: `محلی ${i}`, version: i };
      const serverRow = { id: `r${i}`, name: `سرور ${i}`, version: i + 1000 };
      const write = sync.enqueue(
        {
          connectorId: 'api_products',
          rowId: `r${i}`,
          method: i % 2 === 0 ? 'PUT' : 'POST',
          url: `/rows/${i}`,
          body: localRow,
          localUpdatedAt: (i % 5) * 1000,
          policy,
        },
        0,
      );
      let online = i % 3 !== 0;
      sync.setNetwork(online ? 'online' : 'offline');
      let transportCalls = 0;
      const transport = (): SyncTransportResult => {
        transportCalls += 1;
        if (i % 4 === 0) return { ok: false, error: 'قطعی موقت', permanent: true };
        if (i % 2 === 0) return { ok: true, conflict: true, serverRow, serverUpdatedAt: (i % 7) * 1000 };
        return { ok: true };
      };
      sync.sync(0, transport);
      if (!online) {
        expect(transportCalls, `seed=${i}`).toBe(0);
        expect(write.status).toBe('queued');
        expect(sync.status().status).toBe('offline');
        online = true;
        sync.setNetwork('online');
      }
      // صبر تا زمان تلاش بعدی
      const when = Math.max(write.nextAttemptAtMs, 1) + 400_000;
      sync.sync(when, transport);
      for (const c of sync.conflicts) {
        expect(c.local, `seed=${i}`).toEqual(localRow);
        expect(c.server, `seed=${i}`).toEqual(serverRow);
        if (policy !== 'manual') {
          expect(c.resolved, `seed=${i}`).toBe(true);
          expect(c.backupRow, `seed=${i}`).not.toBeNull();
          expect(c.chosenRow, `seed=${i}`).not.toBeNull();
        } else {
          expect(c.resolved, `seed=${i}`).toBe(false);
          if (!c.resolved) {
            const chosen = sync.resolveManual(c.id, i % 2 === 0 ? 'local' : 'server');
            expect(chosen.backupRow).toEqual(i % 2 === 0 ? serverRow : localRow);
          }
        }
      }
      for (let k = 0; k < 3; k += 1) sync.cacheSet(`c_${k}`, { text: 'د'.repeat(150 + (i % 50)) }, 60, 0);
      expect(sync.status().cacheBytes).toBeLessThanOrEqual(2048);
      expect(isCacheHealthy(sync)).toBe(true);
      if (i % 4 === 0) expect(write.status, `seed=${i}`).toBe('failed');
      else expect(write.status, `seed=${i}`).toBe('synced');
    }
  });
});
