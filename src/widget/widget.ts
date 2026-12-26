// ویجت صفحه‌ی اصلی، میان‌بر، دیپ‌لینک و اشتراک ورودی (مرحله ۵۴)
import type { Json, ProjectIr } from '../ir/types';
import { deepLinkUri, resolveRoute, type RouteResolution } from '../ir/navigation';

export interface WidgetLine {
  id: string;
  title: string;
  value: string;
}

export interface WidgetPlan {
  providerId: string;
  title: string;
  tableId: string | null;
  refreshMinutes: number;
  maxUpdatesPerDay: number;
  batterySafe: boolean;
  privacyNote: string;
  lines: WidgetLine[];
  refreshNote: string;
}

export interface WidgetState {
  status: 'ready' | 'empty' | 'error';
  title: string;
  lines: WidgetLine[];
  message: string;
  updatedLabel: string;
}

export interface AppShortcut {
  id: string;
  label: string;
  deepLink: string;
  pageId: string;
}

export interface SharedInput {
  accepted: boolean;
  text: string;
  kind: string;
  message: string;
}

export const WIDGET_MIN_REFRESH_MINUTES = 30;
export const WIDGET_MAX_REFRESH_MINUTES = 720;

function faNumber(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function formatValue(value: Json | undefined): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return faNumber(value);
  if (typeof value === 'boolean') return value ? 'بله' : 'خیر';
  if (typeof value === 'string') return value.slice(0, 40);
  return JSON.stringify(value).slice(0, 40);
}

export function widgetTitle(ir: ProjectIr): string {
  return ir.app.nameFa.trim() || 'برنامه‌ی من';
}

/** طرح ویجت از IR: داده‌ی زنده از جدول، سقف به‌روزرسانی مورد اعتماد باتری و توضیح حریم خصوصی. */
export function planWidget(ir: ProjectIr, requestedMinutes = 60): WidgetPlan {
  const table = ir.data.tables.find((t) => t.rows.length > 0) ?? ir.data.tables[0] ?? null;
  const refreshMinutes = Math.max(
    WIDGET_MIN_REFRESH_MINUTES,
    Math.min(WIDGET_MAX_REFRESH_MINUTES, Math.round(Number.isFinite(requestedMinutes) ? requestedMinutes : 60)),
  );
  const maxUpdatesPerDay = Math.floor((24 * 60) / refreshMinutes);
  const titleFields = table ? Object.keys(table.rows[0] ?? {}).filter((k) => k !== 'id') : [];
  const titleField = table?.columns.find((c) => c.dataType === 'text' && c.name !== 'id')?.name ?? titleFields[0] ?? 'title';
  const valueField = table?.columns.find((c) => ['money', 'number'].includes(c.dataType))?.name ?? titleFields.find((f) => f !== titleField) ?? null;
  const lines: WidgetLine[] = (table?.rows ?? []).slice(0, 3).map((row, i) => ({
    id: String(row.id ?? `row_${i}`),
    title: formatValue(row[titleField] ?? row.name ?? row.title),
    value: valueField ? formatValue(row[valueField]) : '',
  }));
  return {
    providerId: `widget_${ir.app.packageId.replace(/[^a-z0-9_]/gi, '_')}`,
    title: widgetTitle(ir),
    tableId: table?.id ?? null,
    refreshMinutes,
    maxUpdatesPerDay,
    batterySafe: refreshMinutes >= WIDGET_MIN_REFRESH_MINUTES && maxUpdatesPerDay <= 48,
    privacyNote: 'ویجت فقط داده‌ی عمومی همان جدول را روی صفحه‌ی اصلی نشان می‌دهد؛ به کلید، رمز یا داده‌ی شخصی دسترسی ندارد.',
    lines,
    refreshNote: `هر ${faNumber(refreshMinutes)} دقیقه یک‌بار، حداکثر ${faNumber(maxUpdatesPerDay)} بار در روز؛ بدون بیدارباش دائمی.`,
  };
}

export function widgetState(plan: WidgetPlan, mode: 'normal' | 'empty' | 'error' = 'normal'): WidgetState {
  if (mode === 'error') {
    return {
      status: 'error',
      title: plan.title,
      lines: [],
      message: 'ویجت الان نتوانست داده را تازه کند؛ با باز کردن برنامه دوباره همگام می‌شود.',
      updatedLabel: 'تازه‌سازی ناموفق',
    };
  }
  if (mode === 'empty' || plan.lines.length === 0) {
    return {
      status: 'empty',
      title: plan.title,
      lines: [],
      message: 'هنوز داده‌ای برای نمایش در ویجت نیست.',
      updatedLabel: 'بدون داده',
    };
  }
  return {
    status: 'ready',
    title: plan.title,
    lines: plan.lines,
    message: `${faNumber(plan.lines.length)} مورد تازه`,
    updatedLabel: 'به‌روز',
  };
}

export function buildShortcuts(ir: ProjectIr): AppShortcut[] {
  const out: AppShortcut[] = [];
  const start = ir.pages.find((p) => p.id === ir.app.startPageId);
  if (start) {
    out.push({
      id: 'shortcut_home',
      label: `باز کردن ${start.title}`,
      deepLink: deepLinkUri(ir.app.packageId, start.route),
      pageId: start.id,
    });
  }
  for (const page of ir.pages) {
    if (out.length >= 4) break;
    if (page.id === ir.app.startPageId) continue;
    out.push({
      id: `shortcut_${page.id}`,
      label: page.title,
      deepLink: deepLinkUri(ir.app.packageId, page.route),
      pageId: page.id,
    });
  }
  return out;
}

export function resolveDeepLinkSafe(ir: ProjectIr, url: string): RouteResolution & { human: string } {
  const resolution = resolveRoute(ir, url);
  const human = resolution.notFound
    ? `این نشانی به صفحه‌ای وصل نیست؛ به «${ir.pages.find((p) => p.id === resolution.pageId)?.title ?? 'خانه'}» می‌رویم.`
    : `به صفحه‌ی «${ir.pages.find((p) => p.id === resolution.pageId)?.title ?? resolution.pageId}» می‌رویم.`;
  return { ...resolution, human };
}

export function readSharedInput(intent: { action?: string; type?: string; text?: string } | null): SharedInput {
  if (!intent || typeof intent !== 'object') {
    return { accepted: false, text: '', kind: 'none', message: 'ورودی اشتراک خالی است.' };
  }
  if (intent.action && !['SEND', 'VIEW', 'android.intent.action.SEND'].includes(intent.action)) {
    return { accepted: false, text: '', kind: 'none', message: 'این نوع اشتراک پشتیبانی نمی‌شود.' };
  }
  const type = intent.type ?? 'text/plain';
  if (!type.startsWith('text/')) {
    return { accepted: false, text: '', kind: type, message: 'فقط متن از اشتراک‌گذاری پذیرفته می‌شود.' };
  }
  const raw = (intent.text ?? '').trim();
  if (!raw) return { accepted: false, text: '', kind: type, message: 'متن اشتراک‌شده خالی است.' };
  return {
    accepted: true,
    text: raw.slice(0, 2000),
    kind: type,
    message: `متن اشتراک‌شده دریافت شد (${faNumber(Math.min(raw.length, 2000))} نویسه).`,
  };
}
