// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  CAPABILITY_CATALOG,
  capabilityDef,
  capabilityReport,
  makeCapability,
  permissionResult,
  syncCapability,
  validateCapability,
} from '../src/native/capabilities';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('قابلیت‌های نیتیو و مجوز کمینه (مرحله ۲۰)', () => {
  it('کتابخانه‌ی قابلیت‌ها کامل و هر کدام مجوز و حالت جایگزین دارند', () => {
    expect(CAPABILITY_CATALOG.length).toBe(8);
    for (const def of CAPABILITY_CATALOG) {
      expect(def.reason.length).toBeGreaterThan(4);
      expect(def.fallback.length).toBeGreaterThan(2);
      expect(makeCapability(def.kind).permissions).toEqual(def.permissions);
      expect(validateCapability(makeCapability(def.kind))).toEqual([]);
      expect(permissionResult(def.kind, true).granted).toBe(true);
      const denied = permissionResult(def.kind, false);
      expect(denied.granted).toBe(false);
      expect(denied.fallback).toBe(true);
      expect(denied.message).toContain(def.fallback);
    }
    expect(capabilityDef('unknown')).toBeUndefined();
    expect(() => makeCapability('unknown')).toThrow();
  });

  it('قرارداد: روشن/خاموش کردن قابلیت از Command Bus مجوز را کم و زیاد می‌کند', () => {
    const bus = new CommandBus(base());
    const cap = makeCapability('camera', 'cap_cam');
    bus.applyTransaction({ title: 'دوربین', actor: 'human', commands: [{ type: 'nativeCapabilitySet', capability: cap }] }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    expect(capabilityReport(bus.state).permissions).toContain('android.permission.CAMERA');
    const off = syncCapability(cap, false);
    bus.applyTransaction({ title: 'خاموش', actor: 'human', commands: [{ type: 'nativeCapabilitySet', capability: off }] }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.native.capabilities.find((c) => c.id === 'cap_cam')!.permissions).toEqual([]);
    expect(capabilityReport(bus.state).permissions).not.toContain('android.permission.CAMERA');
    bus.applyTransaction({ title: 'حذف', actor: 'human', commands: [{ type: 'nativeCapabilityRemove', id: 'cap_cam' }] }, { confirmed: true });
    expect(bus.state.native.capabilities.some((c) => c.id === 'cap_cam')).toBe(false);
    expect(() => bus.applyTransaction({ title: 'حذف', actor: 'human', commands: [{ type: 'nativeCapabilityRemove', id: 'cap_cam' }] }, { confirmed: true })).toThrow();
  });

  it('خطاها: مجوز اضافه/کم، قابلیت خاموش با مجوز و دلیل خالی رد می‌شود', () => {
    const bus = new CommandBus(base());
    const bad = (cap: any) => () => bus.applyTransaction({ title: 'بد', actor: 'human', commands: [{ type: 'nativeCapabilitySet', capability: cap }] }, { confirmed: true });
    const cam = makeCapability('camera', 'c1');
    expect(bad({ ...cam, permissions: ['android.permission.CAMERA', 'android.permission.READ_SMS'] })).toThrow();
    expect(bad({ ...cam, permissions: [] })).toThrow();
    expect(bad({ ...cam, enabled: false })).toThrow();
    expect(bad({ ...cam, reason: '   ' })).toThrow();
    expect(bad({ ...cam, kind: 'telepathy' })).toThrow();
    // قابلیت بدون مجوز (share) خاموش بدون مجوز معتبر است
    const share = makeCapability('share', 's1', false);
    bus.applyTransaction({ title: 'اشتراک', actor: 'human', commands: [{ type: 'nativeCapabilitySet', capability: share }] }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب قابلیت و مجوز معتبر می‌ماند', () => {
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      const def = CAPABILITY_CATALOG[i % CAPABILITY_CATALOG.length];
      const enabled = i % 2 === 0;
      ir.native.capabilities.push(makeCapability(def.kind, `cap_${i}`, enabled));
      expect(validateIr(ir)).toEqual([]);
      const report = capabilityReport(ir);
      if (enabled && def.permissions.length > 0) expect(report.permissions).toContain(def.permissions[0]);
    }
  });
});
