import { describe, expect, it } from 'vitest';
import demoIr from '../src/generated/preview-demo-ir.json';
import { CommandBus, diffIr, systemToastError } from '../src/ir/bus';
import type { Command, ProjectIr, Transaction } from '../src/ir/types';
import { validateIr } from '../src/ir/validate';

const demo = demoIr as unknown as ProjectIr;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function busy() {
  return new CommandBus(clone(demo));
}

function tx(actor: Transaction['actor'], title: string, commands: Command[]): Transaction {
  return { title, actor, commands };
}

describe('IR و Command Bus در رابط', () => {
  it('IR نمونه معتبر است و خطای اعتبارسنجی ساخت‌یافته می‌دهد', () => {
    expect(validateIr(clone(demo))).toEqual([]);
    const broken = clone(demo);
    broken.pages[0].root.children[0].props.titleKey = 'missing.key';
    broken.theme.colors.light.ink = '#ffffff';
    broken.pages[0].root.children[1].children[0].props.background = '#ff0000';
    const codes = validateIr(broken).map((i) => i.code);
    expect(codes).toContain('i18n.missingKey');
    expect(codes).toContain('theme.contrast');
    expect(codes).toContain('color.notToken');
  });

  it('تغییر متن، Undo و Redo دقیق کار می‌کنند و Diff فارسی است', () => {
    const bus = busy();
    const initial = JSON.stringify(bus.state);
    const result = bus.applyTransaction(
      tx('human', 'تغییر عنوان اصلی', [
        { type: 'textSet', key: 'home.title', value: 'چای و خوراکی تازه' },
      ]),
    );
    expect(result.diff[0].title).toContain('home.title');
    expect(result.diff[0].before).toBe('چای و خوراکی‌های خانه');
    expect(result.diff[0].after).toBe('چای و خوراکی تازه');
    expect(bus.state.i18n.strings.fa['home.title']).toBe('چای و خوراکی تازه');
    expect(bus.undoDepth).toBe(1);
    bus.undo('human');
    expect(JSON.stringify(bus.state)).toBe(initial);
    bus.redo('human');
    expect(bus.state.i18n.strings.fa['home.title']).toBe('چای و خوراکی تازه');
    expect(bus.redoDepth).toBe(0);
  });

  it('تراکنش اتمیک است و خطای وسط کار همه چیز را برمی‌گرداند', () => {
    const bus = busy();
    const before = JSON.stringify(bus.state);
    const bad = tx('human', 'خراب', [
      { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'background', value: 'accent' },
      { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'background', value: '#abcdef' },
    ]);
    expect(() => bus.applyTransaction(bad)).toThrowError(/نامعتبر/);
    expect(JSON.stringify(bus.state)).toBe(before);
    expect(bus.undoDepth).toBe(0);
    expect(bus.log[bus.log.length - 1].status).toBe('rejected');
  });

  it('حذف تأیید انسان می‌خواهد و ایجنت نمی‌تواند دورش بزند؛ چک‌پوینت خودکار می‌سازد', () => {
    const bus = busy();
    const removal = tx('agent', 'حذف دکمه‌ی فرم', [
      { type: 'componentRemove', pageId: 'page_home', nodeId: 'btn_contact' },
    ]);
    let error: unknown;
    try {
      bus.applyTransaction(removal);
    } catch (e) {
      error = e;
    }
    const data = systemToastError(error);
    expect(data.kind).toBe('confirmationRequired');
    expect(data.reasons?.length).toBeGreaterThan(0);
    expect(data.diff?.length).toBeGreaterThan(0);
    expect(bus.state.pages[0].root.children[1].children.some((n) => n.id === 'btn_contact')).toBe(true);

    const result = bus.applyTransaction(removal, { confirmed: true });
    expect(result.autoCheckpoint?.auto).toBe(true);
    expect(bus.state.pages[0].root.children[1].children.some((n) => n.id === 'btn_contact')).toBe(false);
    expect(bus.state.logic.workflows.some((w) => w.id === 'wf_go_form')).toBe(false);
    expect(validateIr(bus.state)).toEqual([]);
    bus.undo('human');
    expect(bus.state.pages[0].root.children[1].children.some((n) => n.id === 'btn_contact')).toBe(true);
  });

  it('تکثیر جزء ورک‌فلو‌ی آن را هم با شناسه‌ی تازه کپی می‌کند', () => {
    const bus = busy();
    const before = bus.checkpointList.length;
    const result = bus.applyTransaction(
      tx('human', 'تکثیر دکمه‌ی فرم', [
        { type: 'componentDuplicate', pageId: 'page_home', nodeId: 'btn_contact' },
      ]),
    );
    expect(result.diff.length).toBeGreaterThan(0);
    const children = bus.state.pages[0].root.children[1].children;
    const copy = children.find((n) => n.id === 'btn_contact_copy');
    expect(copy).toBeTruthy();
    expect(copy?.events.tap).toBe('wf_go_form_copy');
    expect(bus.state.logic.workflows.some((w) => w.id === 'wf_go_form_copy')).toBe(true);
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.checkpointList.length).toBe(before);
  });

  it('راز و رنگ دستی و متن خالی رد می‌شوند و لاگ راز ندارد', () => {
    const bus = busy();
    const fake = `sk-${'q'.repeat(24)}`;
    const badText = tx('agent', `نوشتن ${fake}`, [
      { type: 'textSet', key: 'home.title', value: fake },
    ]);
    expect(() => bus.applyTransaction(badText, { confirmed: true })).toThrow();
    expect(JSON.stringify(bus.log)).not.toContain(fake);
    expect(bus.state.i18n.strings.fa['home.title']).toBe('چای و خوراکی‌های خانه');

    const rawHex = tx('human', 'رنگ دستی', [
      { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'background', value: '#123456' },
    ]);
    expect(() => bus.applyTransaction(rawHex)).toThrow();
    expect(validateIr(bus.state)).toEqual([]);
  });

  it('چک‌پوینت و undoUntil چند تراکنش را دقیق برمی‌گردانند', () => {
    const bus = busy();
    const fp0 = JSON.stringify(bus.state);
    const r1 = bus.applyTransaction(
      tx('agent', 'گام یک', [
        { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'background', value: 'primarySoft' },
      ]),
      { confirmed: true },
    );
    bus.applyTransaction(
      tx('agent', 'گام دو', [
        { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'background', value: 'accentSoft' },
      ]),
      { confirmed: true },
    );
    const cp = bus.createCheckpoint('نقطه‌ی امن', false);
    expect(cp.fingerprint.length).toBe(64);
    bus.applyTransaction(
      tx('agent', 'گام سه', [
        { type: 'textSet', key: 'home.title', value: 'عنوان سه' },
      ]),
      { confirmed: true },
    );
    const undo = bus.undoUntil(r1.transactionId, 'human');
    expect(undo.revertedCount).toBe(3);
    expect(JSON.stringify(bus.state)).toBe(fp0);
    const restored = bus.restoreCheckpoint(cp.id, 'human');
    expect(restored.diff.length).toBeGreaterThan(0);
    expect(bus.state.pages[0].root.children[1].children[0].props.background).toBe('accentSoft');
  });

  it('diff خالی فقط برای IR یکسان است', () => {
    expect(diffIr(demo, clone(demo))).toEqual([]);
    const changed = clone(demo);
    changed.theme.mode = 'dark';
    expect(diffIr(demo, changed).some((d) => d.path === 'theme.mode')).toBe(true);
  });
});
