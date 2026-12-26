// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { planAddComponent } from '../src/lib/componentFactory';
import {
  DEFAULT_CHANNELS,
  SPAM_POLICY,
  buildSyncWork,
  isBackgroundServiceAllowed,
  keepRecentDeliveries,
  normalizeChannel,
  notificationPermission,
  routeFromNotification,
  scheduleReminder,
  validateSchedule,
} from '../src/native/notifications';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('نوتیفیکیشن و کار پس‌زمینه (مرحله ۲۳)', () => {
  it('کانال، اجازه‌ی اندروید ۱۳ و حالت رد', () => {
    expect(DEFAULT_CHANNELS.length).toBeGreaterThanOrEqual(3);
    expect(normalizeChannel({ id: 'c1' }).name).toBe('کانال');
    expect(notificationPermission(32, false).allowed).toBe(false);
    expect(notificationPermission(33, true).allowed).toBe(true);
    expect(notificationPermission(33, false)).toMatchObject({ allowed: false, canAsk: true });
    expect(notificationPermission(33, false).message).toContain('داخل برنامه');
  });

  it('زمان‌بندی، ضد اسپم و مسیر باز شدن صفحه از اعلان', () => {
    const now = 1_000_000;
    const first = scheduleReminder({ id: 'r1', title: 'سفارش آماده شد', delayMins: 60, pageId: 'page_order', now });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('failed');
    expect(first.item.workId).toBe('work_r1');
    expect(first.item.channelId).toBe('reminders');
    expect(scheduleReminder({ id: 'r2', title: 'یادآوری', delayMins: 0, now }).ok).toBe(false);
    const existing = [first.item];
    expect(scheduleReminder({ id: 'r1', title: 'تکراری', delayMins: 120, now, existing }).ok).toBe(false);
    const tooClose = scheduleReminder({ id: 'r3', title: 'سفارش آماده شد', delayMins: 60, now, existing });
    expect(tooClose.ok).toBe(false);
    const hourLater = scheduleReminder({ id: 'r4', title: 'یادآوری دوم', delayMins: 180, now, existing });
    expect(hourLater.ok).toBe(true);
    // سقف ساعتی
    const crowded = Array.from({ length: SPAM_POLICY.maxPerHour }, (_, i) => ({ ...first.item, id: `x${i}`, atMs: now + 60 * 60_000 + i * 1000, title: `t${i}` }));
    expect(validateSchedule({ ...first.item, id: 'new', title: 'new' }, now, crowded).some((e) => e.includes('سقف'))).toBe(true);
    expect(keepRecentDeliveries([{ id: 'a', sentAtMs: 0 }, { id: 'b', sentAtMs: 3_000_000 }, { id: 'c', sentAtMs: 3_900_000 }])).toHaveLength(2);
    expect(routeFromNotification(first.item, base().pages.map((p) => p.id), base().app.startPageId).pageId).toBe('page_order');
    expect(routeFromNotification({ ...first.item, pageId: 'missing' }, base().pages.map((p) => p.id), base().app.startPageId).pageId).toBe('page_home');
  });

  it('کار پس‌زمینه با WorkManager و ممنوعیت سرویس همیشه‌بیدار', () => {
    const spec = buildSyncWork({ intervalMinutes: 5, network: true, charging: true });
    expect(spec.periodicMinutes).toBe(15);
    expect(spec.uniqueName).toBe('andia_sync');
    expect(spec.backoff).toBe('exponential');
    expect(buildSyncWork({ intervalMinutes: 5000 }).periodicMinutes).toBe(1440);
    expect(isBackgroundServiceAllowed().allowed).toBe(false);
  });

  it('قرارداد: جزء اعلان قابلیت و مجوز می‌سازد و اعتبارسنجی می‌شود', () => {
    const bus = new CommandBus(base());
    const plan = planAddComponent(bus.state, 'NotificationPanel', 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan');
    bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    const cap = bus.state.native.capabilities.find((c) => c.kind === 'notifications')!;
    expect(cap.enabled).toBe(true);
    expect(cap.permissions).toEqual(['android.permission.POST_NOTIFICATIONS']);
    const bus2 = new CommandBus(base());
    expect(() => bus2.applyTransaction({ title: 'بدون قابلیت', actor: 'human', commands: plan.commands.filter((c) => c.type !== 'nativeCapabilitySet') }, { confirmed: true })).toThrow();
  });

  it('ویژگی‌محور: ۵۱۲ زمان‌بندی تصادفی', () => {
    for (let i = 0; i < 512; i += 1) {
      const res = scheduleReminder({ id: `r${i}`, title: `یادآوری ${i}`, delayMins: 1 + (i % 300), now: 1000 });
      expect(res.ok).toBe(true);
      const spec = buildSyncWork({ intervalMinutes: i });
      expect(spec.periodicMinutes).toBeGreaterThanOrEqual(15);
      expect(spec.periodicMinutes).toBeLessThanOrEqual(1440);
      const p = notificationPermission(i % 40, i % 2 === 0);
      expect(typeof p.allowed).toBe('boolean');
    }
  });
});
