// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  CUSTOM_CAPABILITIES,
  buildCustomFile,
  customContract,
  validateCustomComponent,
  validateCustomFile,
  validateKotlinBody,
} from '../src/custom/custom';
import type { CustomComponent, ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
const goodCode = (name: string) =>
  `@Composable\nfun ${name}(modifier: Modifier = Modifier) {\n    Text("سلام از کد سفارشی")\n}\n`;

describe('فرار Kotlin/Compose و جزء سفارشی (مرحله ۳۱)', () => {
  it('قرارداد: کد سفارشی از Command Bus با Diff و Undo می‌گذرد و IR معتبر می‌ماند', () => {
    const bus = new CommandBus(base());
    const before = JSON.stringify(bus.state);
    const file = buildCustomFile('WelcomeCard', 'none', goodCode('WelcomeCard'), 'کارت خوش‌آمد', 0);
    expect(validateCustomFile(file)).toEqual([]);
    const res = bus.applyTransaction(
      {
        title: 'افزودن کارت سفارشی',
        actor: 'human',
        commands: [{ type: 'customCodeSet', file }],
      },
      { confirmed: true },
    );
    expect(res.diff.some((d) => d.path === 'custom')).toBe(true);
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.custom?.files).toHaveLength(1);

    const comp: CustomComponent = {
      id: 'cc_1',
      name: 'کارت خوش‌آمد',
      fileId: file.id,
      composable: 'WelcomeCard',
      stateKey: 'orderPlaced',
      tableId: bus.state.data.tables[0].id,
    };
    expect(validateCustomComponent(comp, bus.state)).toEqual([]);
    bus.applyTransaction(
      { title: 'افزودن جزء سفارشی', actor: 'human', commands: [{ type: 'customComponentSet', component: comp }] },
      { confirmed: true },
    );
    expect(validateIr(bus.state)).toEqual([]);
    expect(customContract(bus.state).components).toBe(1);
    expect(customContract(bus.state).lines[0]).toContain('WelcomeCard.kt');

    bus.undo('human');
    expect(bus.state.custom?.components).toHaveLength(0);
    bus.undo('human');
    expect(JSON.stringify(bus.state)).toBe(before);

    // حذف فایل، جزء وابسته را هم پاک می‌کند
    bus.redo('human');
    bus.redo('human');
    bus.applyTransaction(
      { title: 'حذف کد سفارشی', actor: 'human', commands: [{ type: 'customCodeRemove', id: file.id }] },
      { confirmed: true },
    );
    expect(bus.state.custom?.files).toHaveLength(0);
    expect(bus.state.custom?.components).toHaveLength(0);
    expect(validateIr(bus.state)).toEqual([]);
  });

  it('خطاها: WebView، مفسر، package، کد نامتوازن، مجوز اضافه و ارجاع شکسته رد می‌شوند', () => {
    for (const snippet of [
      'WebView(ctx).loadUrl("https://x")',
      'DexClassLoader("x", null, null, null)',
      'Runtime.getRuntime().exec("ls")',
      'ProcessBuilder("rm")',
      'package evil.pkg\nfun X() {}',
      'fun Broken() {\n Text("سلام"\n',
      'fun Broken() {\n Text("سلام)\n}',
      'fun Broken() {\n Text() )\n}',
    ]) {
      const check = validateKotlinBody(snippet, 'Bad.kt');
      expect(check.ok, snippet).toBe(false);
    }
    expect(validateKotlinBody('', 'Bad.kt').ok).toBe(false);
    expect(validateKotlinBody(goodCode('Ok'), 'بد.kt').ok).toBe(false);
    expect(validateKotlinBody(goodCode('Ok'), 'Ok.kt').ok).toBe(true);
    expect(validateKotlinBody('val x = "}" // }\n', 'Ok.kt').ok).toBe(true);

    const cam = buildCustomFile('Cam', 'camera', goodCode('Cam'), 'دوربین', 0);
    expect(cam.permissions).toEqual(['android.permission.CAMERA']);
    expect(validateCustomFile({ ...cam, permissions: [] }).length).toBeGreaterThan(0);
    expect(validateCustomFile({ ...cam, permissions: ['android.permission.CAMERA', 'android.permission.INTERNET'] }).length).toBeGreaterThan(0);
    expect(validateCustomFile({ ...cam, capability: 'weird' }).length).toBeGreaterThan(0);
    expect(validateCustomFile({ ...cam, description: '  ' }).length).toBeGreaterThan(0);

    const bus = new CommandBus(base());
    const file = buildCustomFile('Card', 'none', goodCode('Card'), 'کارت', 0);
    bus.applyTransaction({ title: 'کد', actor: 'human', commands: [{ type: 'customCodeSet', file }] }, { confirmed: true });
    const bad = (component: CustomComponent) => () =>
      bus.applyTransaction({ title: 'جزء بد', actor: 'human', commands: [{ type: 'customComponentSet', component }] }, { confirmed: true });
    expect(bad({ id: 'c1', name: 'x', fileId: 'missing', composable: 'Card' })).toThrow();
    expect(bad({ id: 'c1', name: 'x', fileId: file.id, composable: 'Missing' })).toThrow();
    expect(bad({ id: 'c1', name: 'x', fileId: file.id, composable: 'Card', stateKey: 'nope' })).toThrow();
    expect(bad({ id: 'c1', name: 'x', fileId: file.id, composable: 'Card', tableId: 'nope' })).toThrow();
    expect(bad({ id: 'c1', name: 'x', fileId: file.id, composable: '9Bad' })).toThrow();
    expect(bus.state.custom?.components ?? []).toHaveLength(0);
  });

  it('ویژگی‌محور: ۵۱۲ فایل سفارشی معتبر می‌ماند و کد مخرب هرگز رد می‌شود', () => {
    const caps = CUSTOM_CAPABILITIES;
    for (let i = 0; i < 512; i += 1) {
      const cap = caps[i % caps.length];
      const name = `Custom${i}`;
      const ir = base();
      const file = buildCustomFile(name, cap.kind, goodCode(name), `توضیح ${i}`, i % 3);
      file.id = `c_${i}`;
      const check = validateCustomFile(file);
      expect(check, `case ${i}`).toEqual([]);
      const bus = new CommandBus(ir);
      bus.applyTransaction({ title: 'افزودن فایل', actor: 'agent', commands: [{ type: 'customCodeSet', file }] }, { confirmed: true });
      expect(validateIr(bus.state)).toEqual([]);
      if (i % 8 === 0) {
        const evil = { ...file, id: `evil_${i}`, fileName: `Evil${i}.kt`, code: `fun Evil${i}() { WebView(this).loadUrl("x") }` };
        expect(() =>
          bus.applyTransaction({ title: 'کد ممنوع', actor: 'agent', commands: [{ type: 'customCodeSet', file: evil }] }, { confirmed: true }),
        ).toThrow();
        expect(bus.state.custom?.files.some((f) => f.fileName === `Evil${i}.kt`)).toBe(false);
      }
    }
  }, 30000);
});
