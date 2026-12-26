// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  DSL_GUIDE,
  dslCompletions,
  dslToCommands,
  parseDsl,
  printDsl,
  printWorkflow,
  roundtripDsl,
  workflowsToDsl,
} from '../src/logic/dsl';
import type { ProjectIr, Workflow } from '../src/ir/types';

function base(): ProjectIr {
  const ir = JSON.parse(JSON.stringify(template)) as ProjectIr;
  ir.logic.appState.push(
    { id: 'st_counter', name: 'counter', kind: 'number', initial: 1 },
    { id: 'st_flag', name: 'flag', kind: 'bool', initial: false },
    { id: 'st_total', name: 'total', kind: 'number', initial: 0 },
  );
  return ir;
}

const SAMPLE = `# منطق تازه
workflow wf_agent_demo "پس‌انداز امتیاز" on appStart {
  set counter = 2
  add counter 3
  toggle flag
  calc total = counter * 2
  cart.clear
  toast "order.success"
  delay 120
  call wf_go_products
}`;

describe('DSL تایپ‌دار منطق (مرحله ۳۰)', () => {
  it('تبدیل بلوک به DSL و برگشت بدون اتلاف برای همه‌ی ورک‌فلوهای قالب', () => {
    const ir = base();
    const text = workflowsToDsl(ir);
    expect(text).toBe(printDsl(ir.logic.workflows));
    expect(text).toBe(workflowsToDsl(ir));
    const rt = roundtripDsl(ir.logic.workflows, ir);
    expect(rt.issues).toEqual([]);
    expect(rt.same).toBe(true);
    expect(DSL_GUIDE.length).toBeGreaterThanOrEqual(10);
    const labels = dslCompletions(ir).map((c) => c.label);
    expect(labels).toContain('counter');
    expect(labels).toContain('page_home');
    expect(labels).toContain('navigate');
    expect(labels).toContain('wf_go_products');
  });

  it('اعمال DSL از Command Bus می‌گذرد و IR معتبر و قابل Undo است', () => {
    const ir = base();
    const parsed = parseDsl(SAMPLE, ir);
    expect(parsed.issues).toEqual([]);
    expect(parsed.ok).toBe(true);
    expect(parsed.workflows[0].steps.map((s) => s.op)).toEqual([
      'state.set',
      'state.add',
      'state.toggle',
      'state.calc',
      'cart.clear',
      'toast',
      'delay',
      'workflow.call',
    ]);
    const bus = new CommandBus(ir);
    const before = JSON.stringify(bus.state.logic);
    const { commands, issues } = dslToCommands(SAMPLE, bus.state);
    expect(issues).toEqual([]);
    bus.applyTransaction({ title: 'اعمال DSL', actor: 'human', commands }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.logic.workflows.some((w) => w.id === 'wf_agent_demo')).toBe(true);
    expect(bus.log[bus.log.length - 1].title).toBe('اعمال DSL');
    bus.undo('human');
    expect(JSON.stringify(bus.state.logic)).toBe(before);
  });

  it('خطای نوع و ارجاع قبل از بیلد با شماره‌ی خط و نام ورک‌فلو برمی‌گردد', () => {
    const ir = base();
    const bad = `workflow wf_bad "بد" on appStart {
  set counter = "متن"
  toggle counter
  set ghost = 1
  calc total = counter % 2
  navigate page_nope
  toast "missing.key"
  call wf_nope
  delay 999999
  jump 2
`;
    const res = parseDsl(bad, ir);
    expect(res.ok).toBe(false);
    expect(res.commands).toEqual([]);
    const messages = res.issues.map((i) => i.message).join(' | ');
    expect(messages).toContain('نمی‌خواند');
    expect(messages).toContain('بولی');
    expect(messages).toContain('تعریف نشده');
    expect(messages).toContain('عملگر');
    expect(messages).toContain('پیدا نشد');
    expect(messages).toContain('جا افتاده');
    expect(res.issues.every((i) => i.line >= 1)).toBe(true);
    expect(res.issues.some((i) => i.line === 2)).toBe(true);
    expect(res.issues.some((i) => i.workflowId === 'wf_bad' || !i.workflowId)).toBe(true);
    expect(dslToCommands(bad, ir).commands).toEqual([]);
    expect(parseDsl('سلام', ir).ok).toBe(false);
  });

  it('ویژگی‌محور: ۵۱۲ ورک‌فلوی تولیدی چاپ و بازخوانی یکسان دارند و خرابی هیچ‌وقت throw نمی‌کند', () => {
    const ir = base();
    const wfs: Workflow[] = [];
    for (let i = 0; i < 512; i += 1) {
      const wf: Workflow = {
        id: `wf_prop_${i}`,
        title: `آزمایش ${i}`,
        trigger: i % 2 === 0 ? 'appStart' : 'timer',
        sourceId: null,
        steps: [
          { op: 'state.set', params: { name: 'counter', value: i % 17 } },
          { op: 'state.add', params: { name: 'counter', value: i % 5 } },
          { op: 'state.toggle', params: { name: 'flag' } },
          { op: 'state.calc', params: { target: 'total', left: 'counter', right: i % 9, operator: ['add', 'sub', 'mul', 'div'][i % 4] } },
          { op: 'delay', params: { ms: i % 1000 } },
        ],
      };
      wfs.push(wf);
      const text = printWorkflow(wf);
      expect(text).toContain(`workflow wf_prop_${i}`);
      const res = parseDsl(text, ir);
      expect(res.ok, text).toBe(true);
      expect(JSON.stringify(res.workflows[0])).toBe(JSON.stringify(wf));
      const garbage = `${text.slice(0, Math.max(1, text.length - (i % 40)))} ??? ${i}`;
      expect(() => parseDsl(garbage, ir)).not.toThrow();
    }
  });
});
