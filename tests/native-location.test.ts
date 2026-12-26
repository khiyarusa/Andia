// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { planAddComponent } from '../src/lib/componentFactory';
import {
  MAX_LIVE_TRACKING_MS,
  backgroundAllowed,
  batteryAdvice,
  buildOfflineMap,
  formatDistance,
  haversineMeters,
  readSensors,
  startTracking,
  stopTracking,
  tickTracking,
} from '../src/native/location';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('موقعیت، نقشه و حسگرها (مرحله ۲۲)', () => {
  it('فاصله، نقشه‌ی آفلاین، بودجه‌ی باتری و حسگرها', () => {
    const a = { lat: 35.7153, lng: 51.4043 };
    const b = { lat: 35.7219, lng: 51.4105 };
    const d = haversineMeters(a, b);
    expect(d).toBeGreaterThan(700);
    expect(d).toBeLessThan(1000);
    expect(formatDistance(450)).toContain('متر');
    expect(formatDistance(2400)).toContain('کیلومتر');
    expect(haversineMeters(a, a)).toBe(0);
    const map = buildOfflineMap(a, true, 'تهران');
    expect(map.mode).toBe('offline');
    expect(map.cells).toHaveLength(25);
    expect(map.marker).toEqual(a);
    const offMap = buildOfflineMap(a, false);
    expect(offMap.mode).toBe('unavailable');
    expect(offMap.message).toContain('دستی');

    let budget = startTracking(1000, 60 * 60 * 1000);
    expect(budget.maxDurationMs).toBe(MAX_LIVE_TRACKING_MS);
    budget = tickTracking(budget, 2000);
    expect(budget.updates).toBe(1);
    budget = tickTracking(budget, 1000 + MAX_LIVE_TRACKING_MS + 1);
    expect(budget.active).toBe(false);
    expect(budget.stoppedReason).toBe('budget');
    expect(tickTracking(startTracking(0), 10, false).stoppedReason).toBe('permission');
    expect(stopTracking(startTracking(0)).stoppedReason).toBe('user');
    expect(backgroundAllowed({ reason: 'کوتاه' }).allowed).toBe(false);
    expect(backgroundAllowed({ reason: 'برای نمایش مسیر سفارش', userConfirmed: false }).allowed).toBe(false);
    expect(backgroundAllowed({ reason: 'برای نمایش مسیر سفارش', userConfirmed: true }).allowed).toBe(true);

    const s = readSensors({ batteryPercent: 12, network: 'offline', lightLux: 5 });
    expect(s.batteryPercent).toBe(12);
    expect(batteryAdvice(s)).toContain('باتری');
    expect(batteryAdvice(readSensors({ network: 'offline', batteryPercent: 80 }))).toContain('آفلاین');
    expect(batteryAdvice(readSensors({ lightLux: 5, batteryPercent: 80 }))).toContain('نور');
    expect(batteryAdvice(readSensors({ batteryPercent: 80, lightLux: 300 }))).toContain('عادی');
  });

  it('قرارداد: نقشه و حسگر با قابلیت خودکار و اعتبارسنجی', () => {
    const bus = new CommandBus(base());
    for (const kind of ['LocationMap', 'SensorMonitor'] as const) {
      const plan = planAddComponent(bus.state, kind, 'page_home', 'home_content', 0);
      if (!('commands' in plan)) throw new Error('plan');
      bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
      expect(validateIr(bus.state)).toEqual([]);
    }
    expect(bus.state.native.capabilities.filter((c) => c.enabled).map((c) => c.kind)).toEqual(expect.arrayContaining(['location', 'sensor']));
    const badPlan = planAddComponent(bus.state, 'LocationMap', 'page_home', 'home_content', 0);
    if (!('commands' in badPlan)) throw new Error('plan2');
    const withoutCap = badPlan.commands.filter((c) => c.type !== 'nativeCapabilitySet');
    const bus2 = new CommandBus(base());
    expect(() => bus2.applyTransaction({ title: 'بدون قابلیت', actor: 'human', commands: withoutCap }, { confirmed: true })).toThrow();
  });

  it('ویژگی‌محور: ۵۱۲ فاصله و حسگر تصادفی', () => {
    for (let i = 0; i < 512; i += 1) {
      const p1 = { lat: -90 + (i % 180), lng: -180 + (i % 360) };
      const p2 = { lat: -89 + (i % 179), lng: -179 + (i % 359) };
      const d = haversineMeters(p1, p2);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(d)).toBe(true);
      expect(formatDistance(d).length).toBeGreaterThan(2);
      const snap = readSensors({ batteryPercent: i % 120 - 10, lightLux: i * 300, motion: (['still', 'walking', 'moving'] as const)[i % 3] });
      expect(snap.batteryPercent).toBeGreaterThanOrEqual(0);
      expect(snap.batteryPercent).toBeLessThanOrEqual(100);
      expect(batteryAdvice(snap).length).toBeGreaterThan(5);
      const b = tickTracking(startTracking(i, 1000), i + (i % 2 === 0 ? 500 : 2000));
      expect(b.active).toBe(i % 2 === 0);
    }
  });
});
