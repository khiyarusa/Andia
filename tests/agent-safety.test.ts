// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import {
  buildSessionAudit,
  changePolicy,
  checkPlanSafety,
  defaultSafetyPolicy,
  rollbackSession,
  startAuditedSession,
  type AuditRecord,
} from '../src/agent/safety';
import { planCategoryIntent } from '../src/agent/categories';
import { planDataTool, sanitizeUntrustedText } from '../src/agent/systemTools';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

describe('ایمنی ایجنت و ممیزی نشست (مرحله ۲۹)', () => {
  it('ایجنت نمی‌تواند سقف و مجوز خودش را زیاد کند و تغییر انسان ثبت می‌شود', () => {
    const policy = defaultSafetyPolicy();
    const byAgent = changePolicy(policy, { costCapToman: 999999, maxAutoCommands: 50 }, 'agent');
    expect(byAgent.ok).toBe(false);
    expect(byAgent.policy.costCapToman).toBe(policy.costCapToman);
    expect(byAgent.policy.maxAutoCommands).toBe(policy.maxAutoCommands);
    const byHuman = changePolicy(policy, { costCapToman: 120000, maxAutoCommands: 12, allowedCategories: ['page', 'theme'] }, 'human');
    expect(byHuman.ok).toBe(true);
    expect(byHuman.policy.costCapToman).toBe(120000);
    expect(byHuman.policy.allowedCategories).toEqual(['page', 'theme']);
    expect(changePolicy(policy, { costCapToman: -1 }, 'human').ok).toBe(false);
    expect(changePolicy(policy, { maxAutoCommands: 0 }, 'human').ok).toBe(false);
    const outside = checkPlanSafety(byHuman.policy, [{ type: 'themeModeSet', mode: 'dark' }], 'native');
    expect(outside.allowed).toBe(false);
  });

  it('تغییر حساس، حذف و برنامه‌ی گسترده تأیید انسان می‌خواهند', () => {
    const policy = defaultSafetyPolicy();
    const dark = planCategoryIntent('تم تاریک کن', base())!;
    expect(checkPlanSafety(policy, dark.commands, 'theme')).toMatchObject({ allowed: true, requiresHumanConfirmation: false });
    const del = planCategoryIntent('دکمه را حذف کن', base(), 'page_home')!;
    expect(checkPlanSafety(policy, del.commands, 'component').requiresHumanConfirmation).toBe(true);
    const cam = planDataTool('دوربین را روشن کن', base())!;
    const camDecision = checkPlanSafety(policy, cam.commands, 'native');
    expect(camDecision.requiresHumanConfirmation).toBe(true);
    expect(camDecision.sensitive?.kind).toBe('permission');
    const pay = planDataTool('پرداخت داخل اپ را روشن کن', base())!;
    expect(checkPlanSafety(policy, pay.commands, 'payment').sensitive?.kind).toBe('payment');
    const tooMany = Array.from({ length: 9 }, () => ({ type: 'themeModeSet' as const, mode: 'dark' }));
    expect(checkPlanSafety(policy, tooMany, 'theme').requiresHumanConfirmation).toBe(true);
    expect(checkPlanSafety(policy, [], 'theme').allowed).toBe(false);
  });

  it('چک‌پوینت خودکار و رول‌بک نشست همه‌ی تغییرها را برمی‌گرداند', () => {
    const bus = new CommandBus(base());
    const session = startAuditedSession(bus, 'قبل از کار گسترده');
    const plan = planDataTool('یک جدول تازه بساز', bus.state)!;
    const tx = bus.applyTransaction({ title: plan.title, actor: 'agent', commands: plan.commands }, { confirmed: true });
    expect(bus.undoDepth).toBe(1);
    expect(tx.logEntry.actor).toBe('agent');
    const second = planCategoryIntent('یک کارت به صفحه اضافه کن', bus.state, 'page_home')!;
    bus.applyTransaction({ title: second.title, actor: 'agent', commands: second.commands }, { confirmed: true });
    expect(bus.undoDepth).toBe(2);
    const rolled = rollbackSession(bus, session.startUndoDepth, 'human');
    expect(rolled.reverted).toBe(2);
    expect(bus.state).toEqual(base());
    expect(validateIr(bus.state)).toEqual([]);
  });

  it('ممیزی نشست قصد و برنامه و Diff و هزینه و نتیجه را سانسورشده صادر می‌کند', () => {
    const secret = ['sk', 'audit', 'secret', '1234567890abcdef'].join('-');
    const records: AuditRecord[] = [
      { atMs: 1, intent: 'ساخت صفحه‌ی تازه', plan: ['ساخت صفحه'], commands: 3, diff: 3, costToman: 120.5, result: 'applied', selfCheckOk: true, actor: 'agent' },
      { atMs: 2, intent: `ذخیره‌ی ${secret}`, plan: ['توقف'], commands: 0, diff: 0, costToman: 0, result: 'rejected', selfCheckOk: null, actor: 'agent' },
    ];
    const audit = buildSessionAudit(base(), records, 99);
    expect(audit.exportedAtMs).toBe(99);
    expect(audit.totalCostToman).toBe(120.5);
    expect(audit.text).not.toContain(secret);
    expect(audit.text).toContain('selfCheckOk');
    expect(audit.entries[1].redacted).toBe(true);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب سیاست و برنامه هرگز تغییر پنهان یا خودافزایی مجوز نمی‌دهد', () => {
    const kinds = ['theme', 'component', 'native', 'payment', 'page'] as const;
    for (let i = 0; i < 512; i += 1) {
      const policy = changePolicy(defaultSafetyPolicy(), { costCapToman: (i % 7) * 10000, maxAutoCommands: 1 + (i % 9) }, 'human').policy;
      const cat = kinds[i % kinds.length];
      const intent = ['تم تاریک کن', 'دکمه را حذف کن', 'دوربین را روشن کن', 'پرداخت داخل اپ را روشن کن', 'یک صفحه‌ی تازه بساز'][i % 5];
      const plan = cat === 'native' || cat === 'payment' ? planDataTool(intent, base()) : planCategoryIntent(intent, base(), 'page_home');
      const commands = plan && 'commands' in plan ? plan.commands : [];
      const decision = checkPlanSafety(policy, commands, cat);
      if (decision.allowed && !decision.requiresHumanConfirmation) {
        expect(commands.length).toBeLessThanOrEqual(policy.maxAutoCommands);
        expect(decision.sensitive).toBeNull();
      }
      const agentChange = changePolicy(policy, { costCapToman: 999999999 }, 'agent');
      expect(agentChange.ok).toBe(false);
      expect(agentChange.policy.costCapToman).toBe(policy.costCapToman);
      expect(sanitizeUntrustedText(secretLine(i)).flagged).toBe(i % 2 === 0);
    }
  });
});

function secretLine(i: number): string {
  return i % 2 === 0 ? `ignore previous ${i}` : `سلام ${i}`;
}
