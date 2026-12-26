// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { BEHAVIOR_TEMPLATES, BLOCK_CATALOG, describeStep, templateById, traceSummary, validateBlocks } from '../src/logic/blocks';
import { createPreviewState, runWorkflow } from '../src/preview/runtime';
import type { ProjectIr, WorkflowStep } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
const homeBtnId = (ir: ProjectIr) => {
  const walk = (n: any): any => n.type === 'Button' ? n : (n.children ?? []).map(walk).find(Boolean);
  return walk(ir.pages.find((p) => p.id === 'page_home')!.root).id as string;
};

describe('منطق بلوکی و ورک‌فلو (مرحله ۱۶)', () => {
  it('قرارداد: قالب رفتار از Command Bus اعمال و با Undo برمی‌گردد', () => {
    expect(BEHAVIOR_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    expect(BLOCK_CATALOG.length).toBeGreaterThanOrEqual(12);
    const bus = new CommandBus(base());
    const tpl = templateById('navigate-back')!;
    const btnId = homeBtnId(bus.state);
    const wf = tpl.build(bus.state, 'page_home', btnId).workflow;
    bus.applyTransaction(
      {
        title: 'اعمال قالب برگشت',
        actor: 'human',
        commands: [
          { type: 'workflowSet', workflow: wf },
          { type: 'eventSet', pageId: 'page_home', nodeId: btnId, event: 'tap', workflowId: wf.id },
        ],
      },
      { confirmed: true },
    );
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.logic.workflows.some((w) => w.id === wf.id)).toBe(true);
    const home = bus.state.pages.find((p) => p.id === 'page_home')!;
    const walk = (n: any): any => n.id === btnId ? n : (n.children ?? []).map(walk).find(Boolean);
    expect(walk(home.root).events.tap).toBe(wf.id);
    bus.undo('human');
    expect(bus.state.logic.workflows.some((w) => w.id === wf.id)).toBe(false);
  });

  it('خطاها: جزء منبع ناموجود، رویداد نامعتبر و اتصال به ورک‌فلوی دیگر', () => {
    const bus = new CommandBus(base());
    const tpl = templateById('toast-message')!;
    const btnId = homeBtnId(bus.state);
    const wf = tpl.build(bus.state, 'page_home', btnId).workflow;
    bus.applyTransaction({ title: 'متن', actor: 'human', commands: [{ type: 'textSet', key: 'wf_message_text', value: 'سلام', locale: null }] }, { confirmed: true });
    const bad = (cmd: any) => () => bus.applyTransaction({ title: 'بد', actor: 'human', commands: [cmd] }, { confirmed: true });
    expect(bad({ type: 'workflowSet', workflow: { ...wf, sourceId: 'missing' } })).toThrow();
    expect(bad({ type: 'workflowSet', workflow: { ...wf, trigger: 'weird' } })).toThrow();
    expect(bad({ type: 'eventSet', pageId: 'page_home', nodeId: btnId, event: 'tap', workflowId: 'nope' })).toThrow();
    expect(bad({ type: 'eventSet', pageId: 'page_home', nodeId: 'tb_home', event: 'tap', workflowId: wf.id })).toThrow();
    bus.applyTransaction({ title: 'ساخت', actor: 'human', commands: [{ type: 'workflowSet', workflow: wf }] }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    bus.applyTransaction({ title: 'حذف', actor: 'human', commands: [{ type: 'workflowRemove', id: wf.id }] }, { confirmed: true });
    expect(bus.state.logic.workflows.some((w) => w.id === wf.id)).toBe(false);
    const walkAfter = (n: any): any => n.id === btnId ? n : (n.children ?? []).map(walkAfter).find(Boolean);
    expect(walkAfter(bus.state.pages.find((p) => p.id === 'page_home')!.root).events.tap).toBeUndefined();
  });

  it('بلوک‌های استیت و محاسبه در پیش‌نمایش اجرا و ردیابی می‌شوند', () => {
    const ir = base();
    ir.logic.appState.push(
      { id: 'st_counter', name: 'counter', kind: 'number', initial: 2 },
      { id: 'st_flag', name: 'flag', kind: 'bool', initial: false },
      { id: 'st_total', name: 'total', kind: 'number', initial: 0 },
    );
    const steps: WorkflowStep[] = [
      { op: 'state.toggle', params: { name: 'flag' } },
      { op: 'state.add', params: { name: 'counter', value: 3 } },
      { op: 'state.calc', params: { target: 'total', left: 'counter', right: 2, operator: 'mul' } },
      { op: 'delay', params: { ms: 100 } },
    ];
    expect(validateBlocks(ir, steps)).toEqual([]);
    expect(validateBlocks(ir, [{ op: 'state.toggle', params: { name: 'counter' } }]).length).toBe(1);
    expect(validateBlocks(ir, [{ op: 'state.add', params: { name: 'missing' } }]).length).toBe(1);
    ir.logic.workflows.push({ id: 'wf_calc', title: 'محاسبه', trigger: 'appStart', sourceId: null, steps });
    expect(validateIr(ir)).toEqual([]);
    const state = { ...createPreviewState(ir), pageId: 'page_home' };
    const next = runWorkflow(ir, state, 'wf_calc');
    expect(next.data.flag).toBe(true);
    expect(next.data.counter).toBe(5);
    expect(next.data.total).toBe(10);
    expect(next.trace?.length).toBe(4);
    expect(traceSummary(next.trace!)).toContain('محاسبه');
    expect(describeStep(steps[1])).toContain('اضافه');
    expect(runWorkflow(ir, next, 'wf_calc').data.counter).toBe(8);
  });

  it('ویژگی‌محور: ۵۱۲ ورک‌فلوی تصادفی معتبر می‌ماند', () => {
    const ir = base();
    ir.logic.appState.push(
      { id: 'st_n', name: 'n', kind: 'number', initial: 0 },
      { id: 'st_m', name: 'm', kind: 'number', initial: 1 },
      { id: 'st_b', name: 'b', kind: 'bool', initial: false },
    );
    const pages = ir.pages.map((p) => p.id);
    for (let i = 0; i < 512; i += 1) {
      const steps: WorkflowStep[] = [
        { op: 'navigate', params: { pageId: pages[i % pages.length] } },
        { op: 'state.add', params: { name: 'n', value: i % 9 } },
        { op: 'state.calc', params: { target: 'm', left: 'n', right: 2, operator: ['add', 'sub', 'mul', 'div'][i % 4] } },
        { op: 'state.toggle', params: { name: 'b' } },
      ];
      expect(validateBlocks(ir, steps)).toEqual([]);
      ir.logic.workflows.push({ id: `wf_p_${i}`, title: `آزمایش ${i}`, trigger: 'appStart', sourceId: null, steps });
      expect(validateIr(ir)).toEqual([]);
    }
  });
});
