// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  PLUGIN_CATALOG,
  buildPluginInstance,
  pluginCapabilities,
  pluginCommands,
  pluginManifest,
  pluginRemovalCommands,
  pluginSettingCommand,
  pluginUpdateCommands,
  pluginVacancies,
  validatePluginInstance,
  validatePluginSettings,
} from '../src/plugins/catalog';
import { buildCustomFile, validateCustomFile } from '../src/custom/custom';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('افزونه و پکیج سیستم (مرحله ۳۲)', () => {
  it('قرارداد: کاتالوگ سه افزونه‌ی نمونه با مجوز اعلام‌شده و نصب/حذف/به‌روزرسانی از Command Bus', () => {
    expect(PLUGIN_CATALOG.map((p) => p.id)).toEqual(['payment-gateway', 'map-advanced', 'chart-advanced']);
    const ir = base();
    ir.native.capabilities.push({
      id: 'cap_payment_demo',
      kind: 'payment',
      enabled: true,
      permissions: [],
      reason: 'برای پرداخت داخل اپ',
    });
    ir.pages[0].root.children.push({
      id: 'pay_panel_demo',
      type: 'PaymentPanel',
      name: 'پرداخت نمونه',
      props: {},
      children: [],
      events: {},
    });
    expect(validateIr(ir)).toEqual([]);
    const bus = new CommandBus(ir);
    const before = JSON.stringify(bus.state);
    const pay = pluginManifest('payment-gateway')!;
    expect(pay.permissions).toEqual([]);
    expect(validatePluginInstance(buildPluginInstance(pay))).toEqual([]);
    const res = bus.applyTransaction(
      { title: 'نصب درگاه پرداخت', actor: 'human', commands: pluginCommands(pay) },
      { confirmed: true },
    );
    expect(res.diff.some((d) => d.path === 'plugins')).toBe(true);
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.plugins).toHaveLength(1);
    expect(pluginCapabilities(bus.state)).toContain('payment.gateway');

    // حذف پروژه را خراب نمی‌کند و جای خالی روشن است
    expect(pluginVacancies(bus.state).some((v) => v.pluginId === 'payment-gateway')).toBe(false);
    bus.applyTransaction(
      { title: 'حذف افزونه', actor: 'human', commands: pluginRemovalCommands('payment-gateway') },
      { confirmed: true },
    );
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.plugins).toHaveLength(0);
    const vacanciesAfter = pluginVacancies(bus.state);
    expect(vacanciesAfter.some((v) => v.pluginId === 'payment-gateway' && v.nodeId === 'pay_panel_demo')).toBe(true);
    expect(vacanciesAfter.find((v) => v.nodeId === 'pay_panel_demo')?.message).toContain('پرداخت در محل');

    // به‌روزرسانی نسخه‌ی قدیمی نگه‌داشته می‌شود و Diff/Undo دارد
    const old = { ...buildPluginInstance(pay), version: '1.0.0' };
    bus.applyTransaction({ title: 'نصب نسخه‌ی قدیمی', actor: 'human', commands: [{ type: 'pluginInstall', plugin: old }] }, { confirmed: true });
    expect(bus.state.plugins?.[0].version).toBe('1.0.0');
    bus.applyTransaction(
      { title: 'به‌روزرسانی افزونه', actor: 'human', commands: pluginUpdateCommands('payment-gateway')! },
      { confirmed: true },
    );
    expect(bus.state.plugins?.[0].version).toBe(pay.version);
    bus.undo('human');
    expect(bus.state.plugins?.[0].version).toBe('1.0.0');
    bus.undo('human');
    bus.undo('human');
    bus.undo('human');
    expect(JSON.stringify(bus.state)).toBe(before);
  });

  it('خطاها: دسترسی اعلام‌نشده، تنظیم نامعتبر، نصب تکراری و حذف ناموجود رد می‌شوند', () => {
    const map = pluginManifest('map-advanced')!;
    expect(map.permissions).toEqual(['android.permission.ACCESS_FINE_LOCATION']);
    expect(validatePluginInstance({ ...buildPluginInstance(map), permissions: ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.READ_SMS'] }).length).toBeGreaterThan(0);
    expect(validatePluginInstance({ ...buildPluginInstance(map), permissions: [] }).length).toBeGreaterThan(0);
    expect(validatePluginInstance({ ...buildPluginInstance(map), settings: { provider: 'x', cacheSizeMb: 5 } }).length).toBeGreaterThan(0);
    expect(validatePluginInstance({ ...buildPluginInstance(map), settings: { provider: 'x', cacheSizeMb: 40, evil: true } }).length).toBeGreaterThan(0);
    expect(validatePluginSettings(pluginManifest('payment-gateway')!, { gatewayUrl: 'http://insecure', merchantName: 'x', sandbox: true }).length).toBeGreaterThan(0);
    expect(validatePluginSettings(pluginManifest('chart-advanced')!, { palette: 'andia', animate: true, maxPoints: 99999 }).length).toBeGreaterThan(0);
    expect(validatePluginInstance({ ...buildPluginInstance(map), id: 'unknown-plugin' }).length).toBeGreaterThan(0);
    expect(validatePluginInstance({ ...buildPluginInstance(map), version: '1' }).length).toBeGreaterThan(0);

    const bus = new CommandBus(base());
    const badInstall = (plugin: any, confirmed = false) => () =>
      bus.applyTransaction({ title: 'نصب بد', actor: 'agent', commands: [{ type: 'pluginInstall', plugin }] }, { confirmed });
    expect(badInstall({ ...buildPluginInstance(map), permissions: ['android.permission.CAMERA'] })).toThrow();
    expect(badInstall(buildPluginInstance(map))).toThrow(); // تأیید گسترده لازم است
    bus.applyTransaction({ title: 'نصب نقشه', actor: 'human', commands: pluginCommands(map) }, { confirmed: true });
    expect(() => bus.applyTransaction({ title: 'تکراری', actor: 'human', commands: pluginCommands(map) }, { confirmed: true })).toThrow();
    expect(() => bus.applyTransaction({ title: 'تنظیم بد', actor: 'human', commands: pluginSettingCommand('map-advanced', 'cacheSizeMb', 500) }, { confirmed: true })).toThrow();
    expect(() => bus.applyTransaction({ title: 'تنظیم ناشناخته', actor: 'human', commands: pluginSettingCommand('map-advanced', 'evil', 1) }, { confirmed: true })).toThrow();
    expect(() => bus.applyTransaction({ title: 'حذف ناموجود', actor: 'human', commands: pluginRemovalCommands('nope') }, { confirmed: true })).toThrow();
    expect(bus.state.plugins).toHaveLength(1);
    expect(validateIr(bus.state)).toEqual([]);
    expect(pluginVacancies(bus.state).some((v) => v.pluginId === 'map-advanced')).toBe(false);
  });

  it('هر افزونه با کد سفارشی هم ممکن است و مجوز اعلام‌شده‌ی کد کمینه است', () => {
    const bus = new CommandBus(base());
    for (const manifest of PLUGIN_CATALOG) {
      const capKind = manifest.permissions.length ? 'location' : 'none';
      const file = buildCustomFile('PluginAlt', capKind, manifest.codeTemplate, `جایگزین ${manifest.name}`, 0);
      file.id = `alt_${manifest.id}`;
      file.fileName = `Alt_${manifest.id.replace(/-/g, '_')}.kt`;
      expect(validateCustomFile(file)).toEqual([]);
      bus.applyTransaction({ title: 'کد جایگزین افزونه', actor: 'human', commands: [{ type: 'customCodeSet', file }] }, { confirmed: true });
      expect(validateIr(bus.state)).toEqual([]);
    }
    expect(bus.state.custom?.files).toHaveLength(3);
    expect(validateCustomFile({ ...buildCustomFile('X', 'location', '@Composable\nfun X() {}', 'x', 0), permissions: [] }).length).toBeGreaterThan(0);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب افزونه/تنظیم/مجوز/نسخه سالم می‌ماند یا رد می‌شود', () => {
    const idList = ['payment-gateway', 'map-advanced', 'chart-advanced', 'missing'];
    for (let i = 0; i < 512; i += 1) {
      const id = idList[i % idList.length];
      const manifest = pluginManifest(id);
      const bus = new CommandBus(base());
      if (!manifest) {
        const fake = { id, version: '1.0.0', enabled: true, permissions: [], settings: {} };
        expect(validatePluginInstance(fake).length).toBeGreaterThan(0);
        expect(() =>
          bus.applyTransaction({ title: 'ناشناخته', actor: 'human', commands: [{ type: 'pluginInstall', plugin: fake }] }, { confirmed: true }),
        ).toThrow();
        expect(bus.state.plugins ?? []).toHaveLength(0);
        continue;
      }
      const override =
        manifest.id === 'map-advanced'
          ? { provider: `p${i}`, cacheSizeMb: 10 + (i % 191) }
          : manifest.id === 'chart-advanced'
            ? { palette: ['andia', 'warm', 'cool'][i % 3], animate: i % 2 === 0, maxPoints: 10 + (i % 1991) }
            : { gatewayUrl: `https://pay${i}.example.ir/api`, merchantName: `فروشنده ${i}`, sandbox: i % 2 === 0 };
      const plugin = buildPluginInstance(manifest, override as unknown as Record<string, import('../src/ir/types').Json>);
      expect(validatePluginInstance(plugin)).toEqual([]);
      bus.applyTransaction({ title: 'نصب', actor: 'human', commands: [{ type: 'pluginInstall', plugin }] }, { confirmed: true });
      expect(validateIr(bus.state)).toEqual([]);
      const key = manifest.settings[0].key;
      if (i % 5 === 0) {
        bus.applyTransaction({ title: 'تنظیم', actor: 'human', commands: pluginSettingCommand(id, key, plugin.settings[key]) }, { confirmed: true });
      }
      if (i % 11 === 0) {
        bus.applyTransaction({ title: 'حذف', actor: 'human', commands: pluginRemovalCommands(id) }, { confirmed: true });
        expect(validateIr(bus.state)).toEqual([]);
        expect(bus.state.plugins ?? []).toHaveLength(0);
      }
      if (i % 17 === 0) {
        const bad = { ...plugin, permissions: [...plugin.permissions, 'android.permission.READ_SMS'] };
        expect(() =>
          bus.applyTransaction({ title: 'دسترسی اعلام‌نشده', actor: 'agent', commands: [{ type: 'pluginUpdate', plugin: bad }] }, { confirmed: true }),
        ).toThrow();
      }
    }
  }, 30000);
});
