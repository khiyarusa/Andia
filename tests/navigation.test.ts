// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import {
  deepLinkUri,
  navigationSummary,
  normalizePath,
  popHistory,
  pushHistory,
  resolveRoute,
  routeForPage,
} from '../src/ir/navigation';
import { validateIr } from '../src/ir/validate';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('ناوبری عمیق (مرحله ۱۱)', () => {
  it('مسیرها را یکدست می‌کند و دیپ‌لینک، مسیر صفحه و پیدا‌نشده را درست باز می‌کند', () => {
    expect(normalizePath('andia://ir.andia.shop//products/?x=1')).toBe('/products');
    expect(normalizePath('#/cart')).toBe('/cart');
    expect(normalizePath('')).toBe('/');
    const ir = base();
    expect(resolveRoute(ir, '/products').pageId).toBe('page_products');
    expect(resolveRoute(ir, '/cart').pageId).toBe('page_cart');
    const missing = resolveRoute(ir, '/nope');
    expect(missing.notFound).toBe(true);
    expect(missing.pageId).toBe(ir.app.startPageId);
    expect(routeForPage(ir, 'page_cart')).toBe('/cart');
    expect(deepLinkUri('ir.andia.shop', '/products')).toBe('andia://ir.andia.shop/products');
  });

  it('قرارداد: فرمان‌های ناوبری از Command Bus با Undo و اعتبارسنجی', () => {
    const bus = new CommandBus(base());
    bus.applyTransaction(
      {
        title: 'افزودن دیپ‌لینک کالاها',
        actor: 'human',
        commands: [
          { type: 'deeplinkSet', deeplink: { id: 'dl_products', path: '/products', pageId: 'page_products' } },
          { type: 'navigationSettingsSet', notFoundPageId: 'page_home', transition: 'slide' },
          { type: 'navTabSet', kind: 'drawer', tab: { id: 'dr_cart', labelKey: 'nav.cart', pageId: 'page_cart', icon: 'cart' } },
        ],
      },
      { confirmed: true },
    );
    expect(resolveRoute(bus.state, '/products').matchedDeeplinkId).toBe('dl_products');
    expect(bus.state.navigation.notFoundPageId).toBe('page_home');
    expect(bus.state.navigation.drawer).toHaveLength(1);
    expect(navigationSummary(bus.state.navigation)).toContain('دیپ‌لینک');
    expect(validateIr(bus.state)).toEqual([]);
    bus.undo('human');
    expect(bus.state.navigation.deeplinks).toEqual([]);
    expect(bus.state.navigation.drawer).toEqual([]);
  });

  it('خطاها: صفحه‌ی ناموجود، گذار ناشناخته، دیپ‌لینک تکراری و حذف ناموجود', () => {
    const bus = new CommandBus(base());
    const run = (cmd: any) => () =>
      bus.applyTransaction({ title: 'آزمایش', actor: 'human', commands: [cmd] }, { confirmed: true });
    expect(run({ type: 'deeplinkSet', deeplink: { id: 'x', path: 'no-slash', pageId: 'page_home' } })).toThrow();
    expect(run({ type: 'deeplinkSet', deeplink: { id: 'x', path: '/x', pageId: 'missing' } })).toThrow();
    expect(run({ type: 'navigationSettingsSet', transition: 'spin' })).toThrow();
    expect(run({ type: 'navigationSettingsSet', notFoundPageId: 'missing' })).toThrow();
    expect(run({ type: 'deeplinkRemove', id: 'missing' })).toThrow();
    expect(run({ type: 'navTabRemove', kind: 'tabs', id: 'missing' })).toThrow();
    expect(run({ type: 'navTabSet', kind: 'bad', tab: { id: 'a', labelKey: 'nav.cart', pageId: 'page_cart', icon: 'cart' } })).toThrow();
    bus.applyTransaction(
      { title: 'ساخت', actor: 'human', commands: [{ type: 'deeplinkSet', deeplink: { id: 'd1', path: '/cart', pageId: 'page_cart' } }] },
      { confirmed: true },
    );
    expect(() =>
      bus.applyTransaction(
        { title: 'تکراری', actor: 'human', commands: [{ type: 'deeplinkSet', deeplink: { id: 'd1', path: '/products', pageId: 'page_products' } }] },
        { confirmed: true },
      ),
    ).toThrow();
    expect(bus.state.navigation.deeplinks[0].path).toBe('/cart');
  });

  it('پشته‌ی برگشت محدود می‌شود و هرگز گم نمی‌شود', () => {
    let history: string[] = [];
    for (let i = 0; i < 50; i += 1) history = pushHistory(history, `p${i}`, 8);
    expect(history).toHaveLength(8);
    expect(history[7]).toBe('p49');
    const popped = popHistory(history, 'home');
    expect(popped.pageId).toBe('p49');
    expect(popHistory([], 'home').pageId).toBe('home');
  });

  it('ویژگی‌محور: ۵۱۲ مسیر تصادفی همیشه به صفحه‌ی معتبر یا پیدا‌نشده می‌رسد', () => {
    const ir = base();
    ir.navigation.deeplinks = [
      { id: 'dl_p', path: '/p', pageId: 'page_products' },
      { id: 'dl_c', path: '/c', pageId: 'page_cart' },
    ];
    const routes = ['/products', '/cart', '/order', '/p', '/c', '/', '/missing', '//cart/', 'andia://x/cart?x=1'];
    for (let i = 0; i < 512; i += 1) {
      const raw = i % 7 === 0 ? `/x${i}` : routes[i % routes.length];
      const res = resolveRoute(ir, raw);
      expect(ir.pages.some((p) => p.id === res.pageId)).toBe(true);
      expect(normalizePath(raw).startsWith('/')).toBe(true);
      if (res.notFound) expect(res.pageId).toBe(ir.navigation.notFoundPageId ?? ir.app.startPageId);
    }
  });
});
