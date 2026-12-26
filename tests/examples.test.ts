// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { TEMPLATE_GALLERY } from '../src/templates/catalog';
import { EXAMPLE_PATTERNS, applyExample, searchExamples } from '../src/agent/systemTools';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('کتابخانه‌ی مثال و الگوی آماده (مرحله ۵۷)', () => {
  it('قرارداد: کتابخانه هر قالب گالری و هر سیستم اصلی را با متن و داده‌ی فارسی دارد', () => {
    expect(EXAMPLE_PATTERNS.length).toBeGreaterThanOrEqual(18);
    const ids = new Set(EXAMPLE_PATTERNS.map((e) => e.id));
    expect(ids.size).toBe(EXAMPLE_PATTERNS.length);
    for (const tpl of TEMPLATE_GALLERY) {
      expect(ids.has(`example-template-${tpl.id}`), tpl.id).toBe(true);
    }
    for (const sys of ['example-api-connector', 'example-login-guest', 'example-notes-table', 'example-reminder-workflow', 'example-chart-page']) {
      expect(ids.has(sys), sys).toBe(true);
    }
    for (const ex of EXAMPLE_PATTERNS) {
      expect(ex.title.trim().length).toBeGreaterThan(2);
      expect(ex.description.trim().length).toBeGreaterThan(8);
      expect(ex.keywords.length).toBeGreaterThan(0);
      expect(/[\u0600-\u06FF]/.test(ex.title)).toBe(true);
    }
  });

  it('قرارداد: هر مثال روی IR اعمال می‌شود، Diff و Undo دارد و IR معتبر می‌ماند', () => {
    for (const ex of EXAMPLE_PATTERNS) {
      const bus = new CommandBus(base());
      const before = JSON.stringify(bus.state);
      const plan = applyExample(ex.id, bus.state);
      expect(plan, ex.id).not.toBeNull();
      const res = bus.applyTransaction({ title: plan!.title, actor: 'agent', commands: plan!.commands }, { confirmed: true });
      expect(res.diff.length, ex.id).toBeGreaterThan(0);
      expect(validateIr(bus.state), ex.id).toEqual([]);
      expect(bus.state.schemaVersion).toBe(1);
      bus.undo('human');
      expect(JSON.stringify(bus.state), ex.id).toBe(before);
    }
  });

  it('قرارداد: جست‌وجوی انسان و ایجنت و خطای مثال ناموجود/خراب', () => {
    expect(searchExamples('رزرو').some((e) => e.id === 'example-template-reservation')).toBe(true);
    expect(searchExamples('کانکتور').some((e) => e.id === 'example-api-connector')).toBe(true);
    expect(searchExamples('ورود').some((e) => e.id === 'example-login-guest')).toBe(true);
    expect(searchExamples('بنر').some((e) => e.id === 'example-discount-banner')).toBe(true);
    expect(searchExamples('')).toHaveLength(EXAMPLE_PATTERNS.length);
    expect(searchExamples('هیچ‌چیز-نیست')).toEqual([]);
    expect(applyExample('not-there', base())).toBeNull();
    // مثال با IR خراب/بدون صفحه باید امن برگردد نه کرش
    const broken = { ...base(), pages: [] };
    const chart = { ...EXAMPLE_PATTERNS.find((e) => e.id === 'example-chart-page')! };
    expect(chart.build(broken as ProjectIr)).toEqual([]);
  });

  it('ویژگی‌محور: ۵۱۲ بار اعمال و برگشت مثال‌ها با ترکیب‌های مختلف سالم است', () => {
    for (let i = 0; i < 512; i += 1) {
      const ex = EXAMPLE_PATTERNS[i % EXAMPLE_PATTERNS.length];
      const ir = base();
      ir.app.nameFa = `پروژه ${i}`;
      ir.app.versionCode = i + 1;
      const bus = new CommandBus(ir);
      const before = JSON.stringify(bus.state);
      const plan = applyExample(ex.id, bus.state)!;
      bus.applyTransaction({ title: plan.title, actor: 'agent', commands: plan.commands }, { confirmed: true });
      expect(validateIr(bus.state), `seed=${i}:${ex.id}`).toEqual([]);
      if (i % 2 === 0) {
        bus.undo('human');
        expect(JSON.stringify(bus.state), `seed=${i}`).toBe(before);
      } else {
        const query = [ex.keywords[0], ex.title.split(' ')[0], ex.id][i % 3];
        expect(searchExamples(query, 50).some((e) => e.id === ex.id), `seed=${i}:${query}`).toBe(true);
      }
    }
  }, 20000);
});
