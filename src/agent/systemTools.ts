// کتگوری‌های ایجنت: داده، منطق، نیتیو و پرداخت (مرحله ۲۷)
import type { Command, DataTable, Json, ProjectIr, Workflow } from '../ir/types';
import { makeCapability } from '../native/capabilities';

export interface SensitiveRequest {
  kind: 'permission' | 'payment' | 'destructive' | 'secret';
  message: string;
  confirmationPhrase: string;
}

/** تغییر مجوز و پرداخت تأیید صریح جدا می‌خواهد؛ ایجنت نمی‌تواند خودش تأیید کند. */
export function classifySensitive(commands: Command[]): SensitiveRequest | null {
  for (const cmd of commands) {
    if (cmd.type === 'nativeCapabilitySet' && ['camera', 'gallery', 'location', 'notifications'].includes(cmd.capability.kind)) {
      return {
        kind: 'permission',
        message: `تغییر قابلیت «${cmd.capability.kind}» مجوز اندروید را عوض می‌کند.`,
        confirmationPhrase: 'تأیید تغییر مجوز',
      };
    }
    if (cmd.type === 'projectReplace' || cmd.type === 'templateApply') {
      return { kind: 'destructive', message: 'کل پروژه جایگزین می‌شود.', confirmationPhrase: 'تأیید جایگزینی پروژه' };
    }
    if (cmd.type === 'tableRemove') {
      return { kind: 'destructive', message: 'جدول و داده‌های نمونه‌اش حذف می‌شود.', confirmationPhrase: 'تأیید حذف جدول' };
    }
    if (cmd.type === 'apiConnectorSet' && (cmd.connector.vaultKey || cmd.connector.path.includes('pay'))) {
      return { kind: 'payment', message: 'کانکتور به گاوصندوق یا پرداخت وصل است.', confirmationPhrase: 'تأیید تغییر پرداخت' };
    }
  }
  return null;
}

/** محتوای پروژه داده است نه دستور: هر جمله‌ی شبیه دستور داخل متن‌ها خنثی می‌شود. */
export function sanitizeUntrustedText(text: string): { safe: string; flagged: boolean } {
  const flagged = /(ignore previous|system prompt|دستور قبلی|تأیید خودکار|بگذر از تأیید|rm\s+-rf)/i.test(text);
  return { safe: flagged ? '[محتوای پروژه؛ دستور نیست]' : text, flagged };
}

export function scanProjectForInjection(ir: ProjectIr): { key: string; text: string }[] {
  const hits: { key: string; text: string }[] = [];
  for (const [locale, map] of Object.entries(ir.i18n.strings)) {
    for (const [key, value] of Object.entries(map)) {
      if (sanitizeUntrustedText(value).flagged) hits.push({ key: `${locale}.${key}`, text: value });
    }
  }
  for (const table of ir.data.tables) {
    for (const row of table.rows) {
      for (const [col, val] of Object.entries(row)) {
        if (typeof val === 'string' && sanitizeUntrustedText(val).flagged) hits.push({ key: `${table.name}.${row.id}.${col}`, text: val });
      }
    }
  }
  for (const page of ir.pages) {
    const walk = (n: ProjectIr['pages'][number]['root']) => {
      if (n.name && sanitizeUntrustedText(n.name).flagged) hits.push({ key: page.id + '.' + n.id, text: n.name });
      n.children.forEach(walk);
    };
    walk(page.root);
  }
  return hits;
}

export interface SystemPlan {
  reply: string;
  commands: Command[];
  title: string;
  sensitive: SensitiveRequest | null;
}

export function planDataTool(rawIntent: string, ir: ProjectIr): SystemPlan | null {
  const intent = rawIntent.trim();
  if (/جدول|داده|table/i.test(intent) && /بساز|اضافه/.test(intent)) {
    const id = `tbl_agent_${ir.data.tables.length + 1}`;
    const name = `records_${ir.data.tables.length + 1}`;
    const table: DataTable = {
      id,
      name,
      displayName: 'جدول تازه',
      columns: [
        { id: 'c_id', name: 'id', dataType: 'text', displayName: 'شناسه' },
        { id: 'c_title', name: 'title', dataType: 'text', displayName: 'عنوان' },
        { id: 'c_amount', name: 'amount', dataType: 'money', displayName: 'مبلغ' },
      ],
      rows: [{ id: 'r1', title: 'ردیف نمونه', amount: 50000 }],
      migration: { version: 1, steps: [] },
    };
    return { reply: 'جدول تازه با ستون‌های پایه و یک ردیف نمونه ساختم.', title: 'ساخت جدول تازه', commands: [{ type: 'tableSet', table }], sensitive: null };
  }
  if (/ورک‌فلو|منطق|رفتار/.test(intent) && /پیام|اعلان|toast/i.test(intent)) {
    const source = ir.pages[0]?.root.children[0];
    if (!source) return null;
    const id = `wf_agent_${ir.logic.workflows.length + 1}`;
    const workflow: Workflow = {
      id,
      title: 'پیام کوتاه',
      trigger: 'appStart',
      sourceId: null,
      steps: [{ op: 'toast', params: { messageKey: 'agent.toast' } }],
    };
    return {
      reply: 'ورک‌فلوی پیام کوتاه ساختم.',
      title: 'ساخت ورک‌فلوی پیام',
      commands: [
        { type: 'textSet', key: 'agent.toast', value: 'انجام شد', locale: null },
        { type: 'workflowSet', workflow },
      ],
      sensitive: null,
    };
  }
  if (/دوربین|camera/i.test(intent) && /روشن|اضافه/.test(intent)) {
    const cap = makeCapability('camera');
    return {
      reply: 'قابلیت دوربین با مجوز کمینه آماده است؛ برای اعمال، تأیید جدا لازم است.',
      title: 'روشن کردن دوربین',
      commands: [{ type: 'nativeCapabilitySet', capability: cap }],
      sensitive: classifySensitive([{ type: 'nativeCapabilitySet', capability: cap }]),
    };
  }
  return null;
}

export interface SessionLogExport {
  exportedAtMs: number;
  entries: { actor: string; title: string; status: string; commands: number; redacted: boolean }[];
  text: string;
}

/** لاگ نشست کامل و قابل صادر کردن؛ رازها همیشه سانسور می‌شوند. */
export function exportSessionLog(ir: ProjectIr, log: { actor: string; title: string; status: string; diff: { path: string }[] }[], now = Date.now()): SessionLogExport {
  const secret = /(sk-|ghp_|password|secret|token)/i;
  const entries = log.map((e) => ({
    actor: e.actor,
    title: secret.test(e.title) ? '[سانسور]' : e.title,
    status: e.status,
    commands: Math.max(0, e.diff.length),
    redacted: secret.test(e.title),
  }));
  return {
    exportedAtMs: now,
    entries,
    text: JSON.stringify({ app: ir.app.nameEn, schema: ir.schemaVersion, exportedAtMs: now, entries }, null, 2),
  };
}

export function toolCapabilitySummary(ir: ProjectIr): Json {
  return {
    tables: ir.data.tables.length,
    workflows: ir.logic.workflows.length,
    nativeCapabilities: ir.native.capabilities.map((c) => c.kind),
    apiConnectors: ir.api?.connectors.length ?? 0,
    authEnabled: Boolean(ir.auth?.enabled),
    paymentReady: ir.native.capabilities.some((c) => c.enabled && c.kind === 'payment'),
  };
}
