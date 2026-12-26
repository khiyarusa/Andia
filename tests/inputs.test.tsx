// @vitest-environment jsdom
import { render, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { planAddComponent } from '../src/lib/componentFactory';
import { INPUT_LIBRARY } from '../src/components/LibraryPanel';
import { buildRule, VALIDATION_PRESETS } from '../src/lib/validationPresets';
import { PreviewApp } from '../src/preview/PreviewApp';
import { validateForm, saveFormDraft, loadFormDraft, clearFormDraft, createPreviewState } from '../src/preview/runtime';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

function addKinds(kinds: readonly any[]) {
  const bus = new CommandBus(base());
  for (const kind of kinds) {
    const plan = planAddComponent(bus.state, kind, 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan failed ' + kind);
    bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
  }
  return bus;
}

describe('ورودی‌ها و فرم‌ها (مرحله ۱۳)', () => {
  it('قرارداد: هر ورودی با استیت و برچسب ساخته می‌شود و IR معتبر است', () => {
    const bus = addKinds(INPUT_LIBRARY.map((i) => i.kind));
    expect(validateIr(bus.state)).toEqual([]);
    const home = bus.state.pages.find((p) => p.id === 'page_home')!;
    expect(home.state.length).toBeGreaterThanOrEqual(6);
    expect(INPUT_LIBRARY.map((i) => i.kind)).toEqual([
      'NumberField', 'DateField', 'Toggle', 'Slider', 'RadioGroup', 'FileField',
    ]);
    bus.undo('human');
    expect(validateIr(bus.state)).toEqual([]);
  });

  it('قرارداد: پیش‌نمایش ورودی‌ها کار می‌کند و مقدار را در استیت می‌گذارد', () => {
    const bus = addKinds(['NumberField', 'Toggle', 'Slider', 'RadioGroup', 'DateField', 'FileField']);
    const ir = bus.state;
    const { container } = render(
      <PreviewApp
        ir={ir}
        mode="play"
        previewTheme="light"
        largeFont={false}
        scenario="normal"
        onScenarioChange={() => undefined}
        selectedNodeId={null}
        onSelectNode={() => undefined}
      />,
    );
    const toggle = container.querySelector('[role="switch"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    const range = container.querySelector('input[type="range"]') as HTMLInputElement;
    fireEvent.change(range, { target: { value: '60' } });
    expect(range.value).toBe('60');
    const radios = container.querySelectorAll('input[type="radio"]');
    expect(radios.length).toBe(2);
    fireEvent.click(radios[1]);
    expect((radios[1] as HTMLInputElement).checked).toBe(true);
    const numberInput = container.querySelector('input[inputmode="decimal"]') as HTMLInputElement;
    fireEvent.change(numberInput, { target: { value: '۱۲۳۴' } });
    expect(numberInput.value).toContain('۱۲۳۴');
  });

  it('قواعد آماده‌ی فارسی و اعتبارسنجی عدد/تاریخ/فایل', () => {
    expect(VALIDATION_PRESETS.length).toBeGreaterThanOrEqual(10);
    for (const p of VALIDATION_PRESETS) {
      expect(p.message.length).toBeGreaterThan(5);
      expect(p.message).not.toMatch(/\b(password|error|invalid|required)\b/i);
    }
    const bus = addKinds(['NumberField', 'DateField', 'FileField']);
    const home = bus.state.pages.find((p) => p.id === 'page_home')!;
    const walk = (n: any): any[] => [n, ...n.children.flatMap(walk)];
    const all = walk(home.root);
    const numNode = all.find((c) => c.id.startsWith('cmp_numberfield'))!;
    const dateNode = all.find((c) => c.id.startsWith('cmp_datefield'))!;
    const fileNode = all.find((c) => c.id.startsWith('cmp_filefield'))!;
    expect(buildRule(numNode.id, 'min', '1', { param: 10 }).rule).toBe('min');
    expect(() => buildRule(numNode.id, 'nope', 'x')).toThrow();
    const ir = base();
    ir.logic.validations.push(
      { id: 'r_min', fieldId: numNode.id, rule: 'min', message: 'کمتر از ۱۰', param: 10 },
      { id: 'r_date', fieldId: dateNode.id, rule: 'jalaliDate', message: 'تاریخ درست', param: null },
      { id: 'r_file', fieldId: fileNode.id, rule: 'fileSize', message: 'فایل بزرگ', param: 2 },
    );
    const state = createPreviewState(ir);
    state.data[numNode.props.stateKey as string] = 5;
    state.data[dateNode.props.stateKey as string] = '1404/13/40';
    state.data[fileNode.props.stateKey as string] = 'big.pdf';
    state.data[`${String(fileNode.props.stateKey)}SizeMb`] = 9;
    // فیلدها در IR تازه هستند نه ir پایه؛ از همان IR bus استفاده کن
    const busIr = bus.state;
    // فیلدها را داخل یک فرم آزمایشی روی همان صفحه بگذار تا اعتبارسنجی فرم آن‌ها را ببیند
    const walk2 = (n: any): any[] => [n, ...n.children.flatMap(walk2)];
    const homeContent = walk2(busIr.pages[0].root).find((n) => n.id === 'home_content');
    for (const n of [numNode, dateNode, fileNode]) {
      homeContent.children = homeContent.children.filter((c: any) => c.id !== n.id);
    }
    const formNode = { id: 'form_test', type: 'Form', props: {}, children: [numNode, dateNode, fileNode], events: {} };
    homeContent.children.push(formNode);
    busIr.logic.validations.push(
      { id: 'r_min', fieldId: numNode.id, rule: 'min', message: 'کمتر از ۱۰', param: 10 },
      { id: 'r_date', fieldId: dateNode.id, rule: 'jalaliDate', message: 'تاریخ درست', param: null },
      { id: 'r_file', fieldId: fileNode.id, rule: 'fileSize', message: 'فایل بزرگ', param: 2 },
    );
    const st = createPreviewState(busIr);
    st.data[numNode.props.stateKey as string] = 5;
    st.data[dateNode.props.stateKey as string] = '1404/13/40';
    st.data[fileNode.props.stateKey as string] = 'big.pdf';
    st.data[`${String(fileNode.props.stateKey)}SizeMb`] = 9;
    const res = validateForm(busIr, st, formNode.id);
    expect(res.ok).toBe(false);
    expect(res.errors[numNode.id]).toContain('کمتر');
    expect(res.errors[dateNode.id]).toContain('تاریخ');
    expect(res.errors[fileNode.id]).toContain('فایل');
  });

  it('پیش‌نویس فرم ذخیره، خوانده و پاک می‌شود', () => {
    saveFormDraft('form_x', { name: 'امین', total: 3 });
    const d = loadFormDraft('form_x');
    expect(d?.data.name).toBe('امین');
    clearFormDraft('form_x');
    expect(loadFormDraft('form_x')).toBeNull();
    for (let i = 0; i < 512; i += 1) {
      saveFormDraft(`f${i}`, { n: i });
      expect(loadFormDraft(`f${i}`)?.data.n).toBe(i);
      clearFormDraft(`f${i}`);
    }
  });
});
