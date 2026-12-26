// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import {
  WIDGET_MAX_REFRESH_MINUTES,
  WIDGET_MIN_REFRESH_MINUTES,
  buildShortcuts,
  planWidget,
  readSharedInput,
  resolveDeepLinkSafe,
  widgetState,
} from '../src/widget/widget';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('ویجت، میان‌بر و دیپ‌لینک (مرحله ۵۴)', () => {
  it('قرارداد: ویجت داده‌ی زنده می‌گیرد، سقف به‌روزرسانی باتری‌محور دارد و حریم خصوصی روشن است', () => {
    const ir = base();
    const plan = planWidget(ir, 15);
    expect(plan.refreshMinutes).toBe(WIDGET_MIN_REFRESH_MINUTES);
    expect(plan.maxUpdatesPerDay).toBeLessThanOrEqual(48);
    expect(plan.batterySafe).toBe(true);
    expect(plan.lines.length).toBeGreaterThan(0);
    expect(plan.privacyNote).toContain('کلید');
    expect(plan.refreshNote).toContain('دقیقه');
    const slow = planWidget(ir, 9999);
    expect(slow.refreshMinutes).toBe(WIDGET_MAX_REFRESH_MINUTES);
    expect(slow.maxUpdatesPerDay).toBeGreaterThanOrEqual(2);
    const ready = widgetState(plan);
    expect(ready.status).toBe('ready');
    expect(ready.lines).toEqual(plan.lines);
    const empty = widgetState(plan, 'empty');
    expect(empty.status).toBe('empty');
    expect(empty.lines).toEqual([]);
    expect(empty.message).toContain('داده‌ای');
    const error = widgetState(plan, 'error');
    expect(error.status).toBe('error');
    expect(error.message).toContain('نتوانست');
    expect(error.lines).toEqual([]);
  });

  it('قرارداد: میان‌بر و دیپ‌لینک سالم کار می‌کند و دیپ‌لینک خراب صفحه‌ی روشن می‌دهد نه کرش', () => {
    const ir = base();
    const shortcuts = buildShortcuts(ir);
    expect(shortcuts.length).toBeGreaterThanOrEqual(2);
    expect(shortcuts.length).toBeLessThanOrEqual(4);
    expect(shortcuts[0].id).toBe('shortcut_home');
    expect(shortcuts[0].deepLink).toContain('andia://ir.andia.shop/');
    const good = resolveDeepLinkSafe(ir, shortcuts[1].deepLink);
    expect(good.notFound).toBe(false);
    expect(good.pageId).toBe(shortcuts[1].pageId);
    for (const bad of ['andia://ir.andia.shop/???', '::{bad', 'andia://', ''] ) {
      const res = resolveDeepLinkSafe(ir, bad);
      expect(res.pageId).toBe(ir.app.startPageId);
      expect(res.human.length).toBeGreaterThan(4);
      expect(typeof res.pageId).toBe('string');
    }
    expect(resolveDeepLinkSafe(ir, '/products').notFound).toBe(false);
  });

  it('قرارداد: اشتراک ورودی فقط متن سالم را با پیام روشن می‌پذیرد', () => {
    const ok = readSharedInput({ action: 'SEND', type: 'text/plain', text: 'سلام از مرورگر' });
    expect(ok.accepted).toBe(true);
    expect(ok.text).toBe('سلام از مرورگر');
    expect(ok.message).toContain('دریافت');
    expect(readSharedInput(null).accepted).toBe(false);
    expect(readSharedInput({ action: 'SEND', type: 'image/png', text: 'x' }).accepted).toBe(false);
    expect(readSharedInput({ action: 'DELETE', type: 'text/plain', text: 'x' }).accepted).toBe(false);
    expect(readSharedInput({ action: 'SEND', type: 'text/plain', text: '   ' }).accepted).toBe(false);
    const long = readSharedInput({ action: 'SEND', type: 'text/plain', text: 'ب'.repeat(5000) });
    expect(long.accepted).toBe(true);
    expect(long.text.length).toBe(2000);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب جدول/به‌روزرسانی/وضعیت/دیپ‌لینک سالم می‌ماند', () => {
    const modes = ['normal', 'empty', 'error'] as const;
    const routes = ['/products', '/cart', '/missing', 'andia://ir.andia.shop/products', 'andia://x/'];
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      if (i % 5 === 0) ir.data.tables = [];
      const requested = [1, 30, 60, 1439, 2000, 120, 45][i % 7];
      const plan = planWidget(ir, requested);
      expect(plan.refreshMinutes, `seed=${i}`).toBeGreaterThanOrEqual(WIDGET_MIN_REFRESH_MINUTES);
      expect(plan.refreshMinutes).toBeLessThanOrEqual(WIDGET_MAX_REFRESH_MINUTES);
      expect(plan.maxUpdatesPerDay).toBe(Math.floor(1440 / plan.refreshMinutes));
      expect(plan.batterySafe).toBe(true);
      const state = widgetState(plan, modes[i % 3]);
      expect(state.status, `seed=${i}`).toBe(modes[i % 3] === 'normal' ? (plan.lines.length ? 'ready' : 'empty') : modes[i % 3]);
      if (state.status !== 'ready') expect(state.lines).toEqual([]);
      const resolved = resolveDeepLinkSafe(ir, routes[i % routes.length]);
      expect(ir.pages.some((p) => p.id === resolved.pageId), `seed=${i}`).toBe(true);
      const shared = readSharedInput({ action: i % 2 ? 'SEND' : 'VIEW', type: i % 4 === 0 ? 'text/plain' : 'image/png', text: `متن ${i}` });
      expect(shared.accepted).toBe(i % 4 === 0);
    }
  });
});
