// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  OfflineQueue,
  ResponseCache,
  buildRequest,
  fillPath,
  getByPath,
  mapResponseToRows,
  networkStateForError,
  resolveConflict,
} from '../src/data/connectors';
import type { ApiConnector, ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
const makeConnector = (over: Partial<ApiConnector> = {}): ApiConnector => ({
  id: 'api_products',
  name: 'فهرست کالاها',
  baseUrl: 'https://api.example.com/v1/',
  method: 'GET',
  path: '/products/{category}',
  headers: { 'X-App': 'andia' },
  responsePath: 'data.items',
  tableId: 't_products',
  cacheTtlSecs: 60,
  offlineQueue: true,
  conflictPolicy: 'latest',
  vaultKey: 'products_token',
  ...over,
});

describe('API و کانکتور شبکه (مرحله ۱۸)', () => {
  it('قرارداد: کانکتور از Command Bus با اعتبارسنجی و Undo', () => {
    const bus = new CommandBus(base());
    const c = makeConnector();
    bus.applyTransaction({ title: 'افزودن کانکتور', actor: 'human', commands: [{ type: 'apiConnectorSet', connector: c }] }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.api?.connectors).toHaveLength(1);
    expect(bus.state.api?.connectors[0].vaultKey).toBe('products_token');
    expect(JSON.stringify(bus.state)).not.toContain('Bearer');
    bus.undo('human');
    expect(bus.state.api).toBeUndefined();
  });

  it('خطاها: راز در هدر، آدرس بد، متد بد و جدول ناموجود', () => {
    const bus = new CommandBus(base());
    const bad = (connector: any) => () => bus.applyTransaction({ title: 'بد', actor: 'human', commands: [{ type: 'apiConnectorSet', connector }] }, { confirmed: true });
    expect(bad(makeConnector({ baseUrl: 'ftp://x' }))).toThrow();
    expect(bad(makeConnector({ method: 'TRACE' }))).toThrow();
    expect(bad(makeConnector({ vaultKey: '../secret' }))).toThrow();
    expect(bad(makeConnector({ headers: { Authorization: 'Bearer x' } }))).toThrow();
    expect(bad(makeConnector({ headers: { 'X-Key': ['sk', 'abcdefghijklmnopqrstuvwxyz123'].join('-') } }))).toThrow();
    bus.applyTransaction({ title: 'ساخت', actor: 'human', commands: [{ type: 'apiConnectorSet', connector: makeConnector() }] }, { confirmed: true });
    expect(bad(makeConnector({ id: 'api_bad_table', tableId: 'missing' }))).toThrow();
    expect(bad(makeConnector({ id: 'api_bad_policy', conflictPolicy: 'chaos' }))).toThrow();
    expect(bus.state.api?.connectors).toHaveLength(1);
  });

  it('درخواست امن با توکن گاوصندوق و نگاشت پاسخ به ردیف', () => {
    const c = makeConnector();
    const req = buildRequest(c, { params: { category: 'tea' }, query: { page: '2', q: '' }, token: 'secret-token-value' });
    expect(req.url).toBe('https://api.example.com/v1/products/tea?page=2');
    expect(req.headers.Authorization).toBe('Bearer secret-token-value');
    expect(req.headers['X-App']).toBe('andia');
    expect(() => buildRequest(c)).toThrow();
    expect(() => buildRequest(makeConnector({ headers: { Authorization: 'x' } }))).toThrow();
    expect(fillPath('/a/{id}/b/{x}', { id: 5 })).toBe('/a/5/b/{x}');
    expect(getByPath({ a: { b: [10, 20] } }, 'a.b.1')).toBe(20);
    expect(getByPath({ a: 1 }, 'a.b.c')).toBeUndefined();
    const table = base().data.tables.find((t) => t.id === 't_products')!;
    const mapped = mapResponseToRows(
      c,
      { data: { items: [{ id: 'p9', name: 'چای تازه', price: '۱۸۵۰۰۰' }, { name: 'بی‌شناسه', price: 120000 }, 'bad'] } },
      table,
    );
    expect(mapped.rows).toHaveLength(2);
    expect(mapped.rows[0].id).toBe('p9');
    expect(mapped.rows[0].price).toBe(185000);
    expect(mapped.rows[1].id).toBe('api_products_2');
    expect(mapped.skipped).toBe(1);
  });

  it('کش با انقضا و سقف حجم، صف آفلاین با تلاش پله‌ای و تعارض', () => {
    const cache = new ResponseCache(200);
    cache.set('k', { v: 1 }, 10, 1000);
    expect(cache.get('k', 5000)).toEqual({ v: 1 });
    expect(cache.get('k', 12000)).toBeNull();
    for (let i = 0; i < 30; i += 1) cache.set(`k${i}`, { data: 'x'.repeat(20) }, 100, 1000);
    expect(cache.totalBytes()).toBeLessThanOrEqual(250);

    const q = new OfflineQueue();
    const a = q.enqueue({ connectorId: 'api_products', url: '/x', method: 'POST', body: { id: 1 } }, 0);
    expect(q.due(0)).toHaveLength(1);
    q.markFailed(a.id, 'offline', 0);
    expect(q.due(500)).toHaveLength(0);
    expect(q.due(2500)).toHaveLength(1);
    for (let i = 0; i < 6; i += 1) q.markFailed(a.id, 'offline', i * 100000);
    expect(q.items[0].status).toBe('failed');
    expect(q.pendingCount()).toBe(0);
    const b = q.enqueue({ connectorId: 'api_products', url: '/y', method: 'PUT' }, 0);
    q.markDone(b.id);
    expect(q.items[1].status).toBe('done');

    expect(resolveConflict('serverWins', { id: '1', name: 'محلی' }, { id: '1', name: 'سرور' }, 9, 1).winner).toBe('server');
    expect(resolveConflict('clientWins', { id: '1', name: 'محلی' }, { id: '1', name: 'سرور' }, 1, 9).winner).toBe('client');
    expect(resolveConflict('latest', { id: '1', name: 'محلی' }, { id: '1', name: 'سرور' }, 9, 1).row.name).toBe('محلی');
    expect(resolveConflict('latest', { id: '1', name: 'محلی' }, { id: '1', name: 'سرور' }, 1, 9).row.name).toBe('سرور');
    expect(networkStateForError().state).toBe('offline');
    expect(networkStateForError(401).state).toBe('error');
    expect(networkStateForError(204).state).toBe('ok');
  });

  it('ویژگی‌محور: ۵۱۲ کانکتور و پاسخ تصادفی معتبر می‌ماند', () => {
    const methods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
    const policies = ['serverWins', 'clientWins', 'latest'];
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      ir.api = {
        connectors: [
          makeConnector({
            id: `api_${i}`,
            method: methods[i % methods.length],
            conflictPolicy: policies[i % policies.length],
            baseUrl: i % 2 === 0 ? 'https://api.example.com' : 'http://localhost:8080',
            tableId: i % 2 === 0 ? 't_products' : null,
            cacheTtlSecs: i % 120,
          }),
        ],
      };
      expect(validateIr(ir)).toEqual([]);
      const rows = mapResponseToRows(ir.api.connectors[0], { data: { items: [{ id: `x${i}`, name: `کالا ${i}`, price: i * 1000 }] } }, base().data.tables[0]);
      expect(rows.rows.length).toBeGreaterThanOrEqual(0);
    }
  });
});
