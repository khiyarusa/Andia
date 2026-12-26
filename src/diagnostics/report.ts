// ابزار تشخیص، لاگ انسانی و گزارش خطای قابل صادر کردن بدون راز و داده‌ی شخصی (مرحله ۵۶)
import type { ProjectIr } from '../ir/types';
import { validateIr } from '../ir/validate';
import { auditPermissions, auditSecurity } from '../security/audit';
import { compareParity, previewTree } from '../parity/parity';

export type LogKind = 'command' | 'build' | 'agent' | 'system';
export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  atMs: number;
  kind: LogKind;
  level: LogLevel;
  title: string;
  detail?: string;
}

export interface DiagnosticIssue {
  code: string;
  severity: 'critical' | 'warning';
  title: string;
  message: string;
  source: 'reference' | 'permission' | 'preview' | 'security';
  pageId?: string | null;
  nodeId?: string | null;
  fix: string;
}

export interface DiagnosticReport {
  issues: DiagnosticIssue[];
  passed: boolean;
  previewChecked: boolean;
  checked: { pages: number; nodes: number; strings: number; permissions: number; androidNodes: number };
  summary: string;
  humanPreview: string;
  exportText: string;
}

const SECRET_RE = [
  /sk-[A-Za-z0-9_-]{8,}/g,
  /ghp_[A-Za-z0-9]{10,}/g,
  /github_pat_[A-Za-z0-9_]{10,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /-----\s*BEGIN [A-Z ]*PRIVATE KEY-----/g,
  /Bearer\s+[A-Za-z0-9._-]{8,}/gi,
  /(?:password|passwd|secret|token|storepass|keypass)\s*[:=]\s*["']?[^\s"',;]+/gi,
];

const PII_RES = [
  /(?:\+?98|0)9\d{9}/g,
  /[\u06F0-\u06F9]{4}[\s-]?[\u06F0-\u06F9]{4}[\s-]?[\u06F0-\u06F9]{3}/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /\b\d{10}\b/g,
];

export function redactText(text: string): { text: string; redactions: number } {
  let out = text ?? '';
  let redactions = 0;
  for (const re of SECRET_RE) {
    out = out.replace(re, () => {
      redactions += 1;
      return '[راز حذف‌شده]';
    });
  }
  for (const re of PII_RES) {
    out = out.replace(re, () => {
      redactions += 1;
      return '[داده‌ی شخصی حذف‌شده]';
    });
  }
  return { text: out, redactions };
}

export function normalizeLogs(entries: LogEntry[]): { entries: LogEntry[]; redactions: number } {
  let redactions = 0;
  const safe = entries.map((e) => {
    const title = redactText(e.title);
    const detail = e.detail !== undefined ? redactText(e.detail) : null;
    redactions += title.redactions + (detail?.redactions ?? 0);
    return {
      ...e,
      title: title.text,
      detail: detail ? detail.text : e.detail,
    };
  });
  return { entries: safe, redactions };
}

export function filterLogs(
  entries: LogEntry[],
  options: { query?: string; level?: LogLevel | 'all'; kind?: LogKind | 'all' } = {},
): { entries: LogEntry[]; total: number; redactions: number } {
  const safe = normalizeLogs(entries);
  const q = (options.query ?? '').trim().toLowerCase();
  const filtered = safe.entries.filter((e) => {
    if (options.level && options.level !== 'all' && e.level !== options.level) return false;
    if (options.kind && options.kind !== 'all' && e.kind !== options.kind) return false;
    if (!q) return true;
    return `${e.title} ${e.detail ?? ''}`.toLowerCase().includes(q);
  });
  return { entries: filtered, total: entries.length, redactions: safe.redactions };
}

export function diagnoseProject(ir: ProjectIr, androidXml?: string | null, pageId?: string): DiagnosticReport {
  const issues: DiagnosticIssue[] = [];
  const validation = validateIr(ir);
  for (const issue of validation) {
    if (['app.startPageBroken', 'nav.startMismatch', 'binding.stateBroken', 'binding.tableBroken', 'binding.nodeBroken', 'nav.tabPage', 'navigation.tabPage', 'workflow.nodeMissing', 'workflow.pageMissing', 'workflow.invalidTarget'].includes(issue.code) || /broken|missing|notFound/i.test(issue.code)) {
      issues.push({
        code: issue.code,
        severity: 'critical',
        title: 'ارجاع شکسته در پروژه',
        message: issue.message,
        source: 'reference',
        fix: `مسیر ${issue.path} را باز کن و ارجاع را به صفحه/جزء/جدول موجود وصل کن یا جزء مقصد را دوباره بساز.`,
      });
    }
  }
  const perms = auditPermissions(ir);
  for (const p of perms) {
    if (p.declared && !p.used) {
      issues.push({
        code: 'permission.extra',
        severity: 'warning',
        title: 'مجوز اضافی',
        message: `${p.permission}: ${p.message}`,
        source: 'permission',
        fix: `مجوز ${p.permission} را از قابلیت/افزونه/کد سفارشی بردار تا مجوز کمینه بماند.`,
      });
    }
  }
  const security = auditSecurity(ir);
  for (const s of security.secrets) {
    issues.push({
      code: 'security.secret',
      severity: 'critical',
      title: 'راز در پروژه',
      message: s.message,
      source: 'security',
      fix: `مقدار حساس در ${s.where} خط ${s.line} را حذف کن و کلید را در کی‌چین نگه دار.`,
    });
  }
  for (const n of security.network) {
    issues.push({
      code: 'security.network',
      severity: n.severity === 'critical' ? 'critical' : 'warning',
      title: 'مشکل شبکه',
      message: n.problem,
      source: 'security',
      fix: `کانکتور ${n.connectorId} را به https و گاوصندوق توکن اصلاح کن.`,
    });
  }
  let previewChecked = false;
  let androidNodes = 0;
  if (androidXml) {
    previewChecked = true;
    const parity = compareParity(ir, androidXml, pageId);
    androidNodes = parity.outputNodes;
    for (const d of parity.drift) {
      issues.push({
        code: `preview.${d.kind}`,
        severity: d.severity,
        title: 'رانش پیش‌نمایش و خروجی',
        message: d.message,
        source: 'preview',
        pageId: d.pageId,
        nodeId: d.nodeId,
        fix: `نگاشت جزء «${d.culprit}» را در صفحه‌ی ${d.pageId} با پیش‌نمایش برابر کن.`,
      });
    }
  }
  let nodes = 0;
  for (const page of ir.pages) {
    const count = previewTree(ir, page.id).length;
    nodes += count;
  }
  const strings = Object.values(ir.i18n.strings).reduce((sum, m) => sum + Object.keys(m).length, 0);
  const critical = issues.filter((i) => i.severity === 'critical').length;
  const warnings = issues.length - critical;
  const summary =
    issues.length === 0
      ? `تشخیص تمیز است: ${ir.pages.length} صفحه، ${nodes} جزء، ${strings} متن و ${perms.length} مجوز بررسی شد.`
      : `${critical} ایراد بحرانی و ${warnings} هشدار پیدا شد؛ اولی: ${issues[0].message}`;
  const report: DiagnosticReport = {
    issues,
    passed: critical === 0,
    previewChecked,
    checked: { pages: ir.pages.length, nodes, strings, permissions: perms.length, androidNodes },
    summary,
    humanPreview: '',
    exportText: '',
  };
  const exportBody = {
    app: ir.app.nameEn,
    schema: ir.schemaVersion,
    summary,
    checked: report.checked,
    issues: issues.map((i) => ({ code: i.code, severity: i.severity, title: i.title, message: i.message, source: i.source, pageId: i.pageId ?? null, nodeId: i.nodeId ?? null, fix: i.fix })),
  };
  const exported = redactText(JSON.stringify(exportBody, null, 2));
  report.exportText = exported.text;
  report.humanPreview = [
    `گزارش تشخیص ${ir.app.nameFa}`,
    summary,
    ...issues.slice(0, 8).map((i) => `• ${i.title}: ${i.message} — راه رفع: ${i.fix}`),
  ].join('\n');
  return report;
}

export function diagnosticFixPlan(report: DiagnosticReport): { code: string; fix: string }[] {
  return report.issues.map((i) => ({ code: i.code, fix: i.fix }));
}

export function formatLogForDisplay(entry: LogEntry): string {
  const { text } = redactText(`${entry.title}${entry.detail ? ` — ${entry.detail}` : ''}`);
  return text;
}
