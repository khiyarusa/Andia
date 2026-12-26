// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import {
  diagnoseProject,
  diagnosticFixPlan,
  filterLogs,
  formatLogForDisplay,
  redactText,
  type LogEntry,
} from '../src/diagnostics/report';
import { previewTree } from '../src/parity/parity';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

function xmlFor(ir: ProjectIr): string {
  const tree = previewTree(ir);
  const body = tree
    .map(
      (n, i) =>
        `<node resource-id="${n.id}" class="${n.clickable ? 'android.widget.Button' : 'android.widget.TextView'}" text="${n.text}" content-desc="" clickable="${n.clickable}" enabled="true" bounds="[0,${i * 10}][100,${i * 10 + 40}]" />`,
    )
    .join('');
  return `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${body}</hierarchy>`;
}

describe('تشخیص، لاگ و گزارش خطای انسانی (مرحله ۵۶)', () => {
  it('قرارداد: پروژه‌ی سالم تشخیص تمیز و پیش‌نمایش قابل نمایش می‌دهد', () => {
    const ir = base();
    const report = diagnoseProject(ir, xmlFor(ir));
    expect(report.passed).toBe(true);
    expect(report.issues).toEqual([]);
    expect(report.previewChecked).toBe(true);
    expect(report.checked.androidNodes).toBeGreaterThan(2);
    expect(report.summary).toContain('تشخیص تمیز');
    expect(report.humanPreview).toContain('گزارش تشخیص');
    expect(JSON.parse(report.exportText).issues).toEqual([]);
  });

  it('قرارداد: ارجاع شکسته، مجوز اضافی و رانش پیش‌نمایش با جزء مقصر و راه رفع گرفته می‌شود', () => {
    const ir = base();
    const home = ir.pages[0].root.children.find((c) => c.id === 'home_content')!;
    home.children.push({
      id: 'broken_field',
      type: 'TextField',
      props: { labelKey: 'home.cta', bind: 'no_such_state' },
      children: [],
      events: {},
    });
    ir.native.capabilities = [
      { id: 'cap_cam', kind: 'camera', enabled: true, permissions: ['android.permission.CAMERA'], reason: 'دوربین' },
    ];
    const tree = previewTree(ir);
    const xml = `<?xml version='1.0'?><hierarchy>${tree
      .filter((n) => n.id !== tree[0].id)
      .map((n) => `<node resource-id="${n.id}" class="${n.clickable ? 'android.widget.Button' : 'android.widget.TextView'}" text="${n.text}" content-desc="" clickable="${n.clickable}" enabled="true" bounds="[0,0][100,40]" />`)
      .join('')}</hierarchy>`;
    const report = diagnoseProject(ir, xml);
    expect(report.passed).toBe(false);
    expect(report.issues.some((i) => i.source === 'preview' && i.code === 'preview.missing-in-output' && i.nodeId === tree[0].id)).toBe(true);
    expect(report.issues.some((i) => i.source === 'permission' && i.message.includes('CAMERA'))).toBe(true);
    expect(report.issues.some((i) => i.source === 'reference')).toBe(true);
    expect(diagnosticFixPlan(report).length).toBe(report.issues.length);
    expect(diagnosticFixPlan(report)[0].fix.length).toBeGreaterThan(5);
    expect(report.exportText).not.toContain('sk-');
  });

  it('قرارداد: لاگ با جست‌وجو/فیلتر انسانی و حذف راز و داده‌ی شخصی صادر می‌شود', () => {
    const secret = ['sk', 'abcdefghijklmnopqrstuvwxyz123'].join('-');
    const phone = '09121234567';
    const email = 'sara@example.com';
    const logs: LogEntry[] = [
      { id: 'l1', atMs: 1, kind: 'agent', level: 'info', title: 'اعمال بنر', detail: 'انجام شد' },
      { id: 'l2', atMs: 2, kind: 'agent', level: 'error', title: `کلید ${secret}`, detail: `تماس ${phone} و ${email}` },
      { id: 'l3', atMs: 3, kind: 'build', level: 'warn', title: 'بیلد کند بود', detail: 'مصرف حافظه بالا' },
    ];
    const all = filterLogs(logs);
    expect(all.entries).toHaveLength(3);
    expect(all.redactions).toBeGreaterThanOrEqual(3);
    expect(all.entries[1].title).not.toContain(secret);
    expect(all.entries[1].detail).not.toContain(phone);
    expect(all.entries[1].detail).not.toContain(email);
    expect(all.entries[1].title).toContain('راز حذف‌شده');
    expect(filterLogs(logs, { query: 'بنر' }).entries.map((e) => e.id)).toEqual(['l1']);
    expect(filterLogs(logs, { level: 'error' }).entries.map((e) => e.id)).toEqual(['l2']);
    expect(filterLogs(logs, { kind: 'build', level: 'warn' }).entries.map((e) => e.id)).toEqual(['l3']);
    expect(filterLogs(logs, { query: 'نیست' }).entries).toEqual([]);
    expect(formatLogForDisplay(logs[1])).not.toContain(secret);
    expect(redactText('password=hunter2').text).toContain('راز حذف‌شده');
  });

  it('قرارداد: تشخیص پروژه‌ی خراب هیچ استثنایی نمی‌دهد و پیش‌نمایش‌نشده با پیام روشن است', () => {
    const ir = base();
    const report = diagnoseProject(ir);
    expect(report.previewChecked).toBe(false);
    const bad = base();
    bad.app.startPageId = 'missing_page';
    const broken = diagnoseProject(bad);
    expect(broken.passed).toBe(false);
    expect(broken.issues.some((i) => i.source === 'reference')).toBe(true);
  });

  it('ویژگی‌محور: ۵۱۲ لاگ تصادفی راز و داده‌ی شخصی را لو نمی‌دهد و فیلتر پایدار است', () => {
    const secret = ['ghp', '_', 'a'.repeat(28)].join('');
    const levels = ['info', 'warn', 'error'] as const;
    const kinds = ['command', 'build', 'agent', 'system'] as const;
    for (let i = 0; i < 512; i += 1) {
      const phone = `0912${String(1000000 + i).slice(-7)}`;
      const lines: LogEntry[] = [
        { id: `a${i}`, atMs: i, kind: kinds[i % kinds.length], level: levels[i % levels.length], title: `کار ${i}`, detail: `ورودی کاربر ${i}` },
        { id: `b${i}`, atMs: i + 1, kind: 'agent', level: 'error', title: `خطا با کلید ${secret}`, detail: `موبایل ${phone} ایمیل user${i}@test.ir` },
      ];
      const res = filterLogs(lines, { level: i % 2 === 0 ? 'all' : 'error' });
      const joined = res.entries.map((e) => `${e.title} ${e.detail ?? ''}`).join('\n');
      expect(joined, `seed=${i}`).not.toContain(secret);
      expect(joined, `seed=${i}`).not.toContain(phone);
      expect(joined, `seed=${i}`).not.toContain(`user${i}@test.ir`);
      expect(joined).not.toContain('[object Object]');
      const q = filterLogs(lines, { query: `کار ${i}` }).entries;
      expect(q.some((e) => e.id === `a${i}`)).toBe(true);
      expect(res.total).toBe(2);
    }
  });

  it('قرارداد ایجنت: تشخیص از همان ماژول به ایجنت پاسخ انسانی می‌دهد', () => {
    const ir = base();
    const report = diagnoseProject(ir);
    expect(report.summary).toContain('تشخیص');
    const bus = new CommandBus(ir);
    expect(bus.state.pages.length).toBe(ir.pages.length);
    expect(diagnoseProject(bus.state).passed).toBe(true);
  });
});
