// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { LAYOUT_LIBRARY } from '../src/components/LibraryPanel';
import { planAddComponent } from '../src/lib/componentFactory';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('کتابخانه‌ی چیدمان (مرحله ۱۲)', () => {
  it('هر جزء چیدمان با یک برنامه‌ی فرمان ساخته می‌شود و IR معتبر می‌ماند', () => {
    const bus = new CommandBus(base());
    const kinds = ['Section', 'Stack', 'Skeleton', 'EmptyState', 'ErrorState'] as const;
    for (const kind of kinds) {
      const plan = planAddComponent(bus.state, kind, 'page_home', 'home_content', 0);
      expect('commands' in plan).toBe(true);
      if (!('commands' in plan)) continue;
      bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
      expect(validateIr(bus.state)).toEqual([]);
      const found = JSON.stringify(bus.state.pages[0].root);
      expect(found).toContain(plan.nodeId);
    }
    expect(LAYOUT_LIBRARY.length).toBeGreaterThanOrEqual(8);
    expect(new Set(LAYOUT_LIBRARY.map((i) => i.kind)).size).toBe(LAYOUT_LIBRARY.length);
  });

  it('قرارداد: بخش و روی‌هم فرزند می‌پذیرند و جای‌نگهدار/حالت‌ها فرزند نمی‌پذیرند', () => {
    const bus = new CommandBus(base());
    const plan = planAddComponent(bus.state, 'Section', 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan failed');
    bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
    const inner = planAddComponent(bus.state, 'Text', 'page_home', plan.nodeId, 0);
    if (!('commands' in inner)) throw new Error('inner plan failed');
    bus.applyTransaction({ title: inner.title, actor: 'human', commands: inner.commands }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    const bad = planAddComponent(bus.state, 'Skeleton', 'page_home', 'home_content', 0);
    if (!('commands' in bad)) throw new Error('skeleton plan failed');
    bus.applyTransaction({ title: bad.title, actor: 'human', commands: bad.commands }, { confirmed: true });
    const rejected = planAddComponent(bus.state, 'EmptyState', 'page_home', bad.nodeId, 0);
    expect('error' in rejected).toBe(true);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب ظرف و ظاهر معتبر می‌ماند', () => {
    const p = ['none', 'xs', 'sm', 'md', 'lg', 'xl'];
    const r = ['none', 'sm', 'md', 'lg', 'xl', 'full'];
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      const node: any = {
        id: `layout_${i}`,
        type: i % 2 === 0 ? 'Section' : 'Stack',
        props: { padding: p[i % p.length], gap: p[(i * 3) % p.length], radius: r[i % r.length] },
        children: [],
        events: {},
      };
      if (node.type === 'Section') {
        ir.i18n.strings[ir.i18n.defaultLocale][`layout_title_${i}`] = `بخش ${i}`;
        node.props.titleKey = `layout_title_${i}`;
      }
      const container = ir.pages[0].root.children.find((c) => c.id === 'home_content')!;
      container.children.push(node);
      expect(validateIr(ir)).toEqual([]);
    }
  });
});
