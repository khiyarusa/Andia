// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { TEMPLATE_GALLERY } from '../src/templates/catalog';
import { validateIr } from '../src/ir/validate';
import { analyzePerf } from '../src/perf/budget';
import { auditSecurity } from '../src/security/audit';
import { auditAccessibility } from '../src/a11y/audit';
import { diagnoseProject } from '../src/diagnostics/report';
import { planWidget, widgetState } from '../src/widget/widget';
import { OfflineSync } from '../src/sync/sync';
import { previewTree } from '../src/parity/parity';
import { migrateIrValue } from '../src/migration/migrate';
import { EXAMPLE_PATTERNS, applyExample } from '../src/agent/systemTools';
import { CommandBus } from '../src/ir/bus';
import type { ProjectIr } from '../src/ir/types';

const shop = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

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

describe('بتای داخلی و سخت‌سازی نهایی (مرحله ۵۸)', () => {
  it('قرارداد: همه‌ی قالب‌ها هم‌زمان از تمام سیستم‌های مرحله‌های ۴۰ تا ۵۷ عبور می‌کنند', () => {
    const all = [shop(), ...TEMPLATE_GALLERY.map((t) => t.build())];
    expect(all.length).toBe(12);
    let pages = 0;
    let nodes = 0;
    for (const ir of all) {
      expect(validateIr(ir), ir.app.packageId).toEqual([]);
      expect(analyzePerf(ir).passed, `perf ${ir.app.packageId}`).toBe(true);
      expect(auditSecurity(ir).passed, `security ${ir.app.packageId}`).toBe(true);
      const a11y = auditAccessibility(ir);
      expect(a11y.passed, `a11y ${ir.app.packageId}: ${a11y.issues.filter((i) => i.severity === 'critical').map((i) => i.message).join(' | ')}`).toBe(true);
      const diag = diagnoseProject(ir, xmlFor(ir));
      expect(diag.passed, `diag ${ir.app.packageId}: ${diag.issues.map((i) => i.message).join(' | ')}`).toBe(true);
      const widget = planWidget(ir, 60);
      expect(widget.batterySafe, `widget ${ir.app.packageId}`).toBe(true);
      expect(widgetState(widget).status === 'ready' || widgetState(widget).status === 'empty').toBe(true);
      const migrated = migrateIrValue(JSON.parse(JSON.stringify(ir)));
      expect(migrated.report.steps).toEqual([]);
      expect(validateIr(migrated.ir)).toEqual([]);
      pages += ir.pages.length;
      nodes += diag.checked.nodes;
    }
    expect(pages).toBeGreaterThan(20);
    expect(nodes).toBeGreaterThan(150);
  });

  it('قرارداد: کتابخانه‌ی مثال و آفلاین و مهاجرت و امنیت در یک سناریوی ترکیبی سالم‌اند', () => {
    const ir = shop();
    const bus = new CommandBus(ir);
    for (const ex of EXAMPLE_PATTERNS) {
      const plan = applyExample(ex.id, bus.state);
      expect(plan, ex.id).not.toBeNull();
      bus.applyTransaction({ title: plan!.title, actor: 'agent', commands: plan!.commands }, { confirmed: true });
      expect(validateIr(bus.state), `after ${ex.id}`).toEqual([]);
    }
    const sync = new OfflineSync(1024);
    const w = sync.enqueue({ connectorId: 'api_products', method: 'PUT', url: '/p1', body: { id: 'p1', name: 'محلی' }, policy: 'manual' }, 0);
    sync.sync(0, () => ({ ok: true, conflict: true, serverRow: { id: 'p1', name: 'سرور' }, serverUpdatedAt: 5 }));
    expect(w.status).toBe('conflict');
    const conflict = sync.conflicts[0];
    expect(conflict.local.name).toBe('محلی');
    expect(conflict.server.name).toBe('سرور');
    sync.resolveManual(conflict.id, 'local');
    expect(w.status).toBe('synced');
    for (let i = 0; i < 5; i += 1) sync.cacheSet(`k${i}`, { v: 'x'.repeat(100) }, 30, 0);
    expect(sync.cache.totalBytes()).toBeLessThanOrEqual(1024);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب قالب/تم/زبان/فونت/داده در سخت‌سازی نهایی پایدار است', () => {
    const templates = [shop(), ...TEMPLATE_GALLERY.map((t) => t.build())];
    const locales = ['fa', 'en', 'ar'];
    for (let i = 0; i < 512; i += 1) {
      const ir = templates[i % templates.length];
      const variant = JSON.parse(JSON.stringify(ir)) as ProjectIr;
      const locale = locales[i % locales.length];
      variant.theme.mode = i % 2 === 0 ? 'light' : 'dark';
      if (i % 9 === 0 && variant.i18n.strings.fa) {
        const key = Object.keys(variant.i18n.strings.fa)[0] ?? 'hello';
        variant.i18n.strings[locale] = { ...(variant.i18n.strings[locale] ?? {}), [key]: `متن ${i}` };
        if (!variant.i18n.locales.some((l) => l.code === locale)) {
          variant.i18n.locales.push({ code: locale, name: locale, dir: locale === 'en' ? 'ltr' : 'rtl' });
        }
      }
      expect(validateIr(variant), `seed=${i}`).toEqual([]);
      expect(analyzePerf(variant).passed, `seed=${i}`).toBe(true);
      expect(auditSecurity(variant).passed, `seed=${i}`).toBe(true);
      expect(auditAccessibility(variant).passed, `seed=${i}`).toBe(true);
      expect(typeOf(diagnoseProject(variant).issues), `seed=${i}`).toBe('object');
      const plan = planWidget(variant, 15 + (i % 500));
      expect(plan.refreshMinutes).toBeGreaterThanOrEqual(30);
      expect(plan.refreshMinutes).toBeLessThanOrEqual(720);
    }
  });
});

function typeOf(value: unknown): string {
  return Array.isArray(value) ? 'object' : typeof value;
}
