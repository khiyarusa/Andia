// مهاجرت زنجیره‌ای IR و وارد کردن پروژه/قالب/جزء سفارشی از فایل (مرحله ۵۱)
import type { Command, CustomComponent, CustomFile, ProjectIr } from '../ir/types';
import { CommandBus } from '../ir/bus';
import { containsSecret, validateIr } from '../ir/validate';
import type { ProjectStore } from '../project/store';

export interface MigrationStep {
  from: number;
  to: number;
  title: string;
  details: string[];
}

export interface MigrationReport {
  fromVersion: number;
  toVersion: number;
  steps: MigrationStep[];
  preserved: { pages: number; tables: number; rows: number; strings: number };
  warnings: string[];
}

export interface MigratedProject {
  ir: ProjectIr;
  report: MigrationReport;
}

export type ImportKind = 'project' | 'bundle' | 'template' | 'custom';

export interface ImportResult {
  kind: ImportKind;
  ir: ProjectIr;
  report: MigrationReport;
  summary: string;
  checkpointId: string | null;
}

const CURRENT_SCHEMA_VERSION = 1;

const V0_ALLOWED = [
  'schemaVersion',
  'version',
  'versionCode',
  'name',
  'appName',
  'package',
  'packageId',
  'screens',
  'pages',
  'theme',
  'navigation',
  'data',
  'logic',
  'native',
  'i18n',
  'assets',
  'output',
  'api',
  'auth',
  'custom',
  'plugins',
];

function defaultTheme() {
  return {
    mode: 'system',
    colors: {
      light: {
        background: '#fbf7ef',
        surface: '#ffffff',
        surfaceVariant: '#f4ecdd',
        primary: '#17654f',
        onPrimary: '#fffaf0',
        primarySoft: '#dcece5',
        ink: '#1f2a25',
        inkSoft: '#5f6c65',
        outline: '#e9dfcd',
        accent: '#e7a94f',
        accentSoft: '#f9e7c6',
        accentInk: '#6b4510',
        danger: '#a63d35',
        dangerSoft: '#f6ded9',
        success: '#2c7857',
        successSoft: '#dcefe5',
      },
      dark: {
        background: '#101613',
        surface: '#18211d',
        surfaceVariant: '#212e28',
        primary: '#3aa383',
        onPrimary: '#06130e',
        primarySoft: '#193b31',
        ink: '#f3f5ef',
        inkSoft: '#b6c0b9',
        outline: '#2a3832',
        accent: '#eab866',
        accentSoft: '#3b3020',
        accentInk: '#f4cf8e',
        danger: '#ef8075',
        dangerSoft: '#3c2220',
        success: '#6cc79b',
        successSoft: '#1c3a2c',
      },
    },
    fontFamily: 'Vazirmatn',
    spacing: { none: 0, xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
    radius: { none: 0, sm: 8, md: 12, lg: 20, xl: 28, full: 999 },
    fontSizes: { xs: 11, sm: 13, md: 15, lg: 18, xl: 24, xxl: 30 },
    weights: { regular: 400, medium: 500, semibold: 600, bold: 700 },
    elevation: { none: 0, sm: 1, md: 3 },
  };
}

function normalizeNode(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const node = raw as Record<string, unknown>;
  return {
    ...node,
    name: node.name ?? null,
    props: node.props && typeof node.props === 'object' ? node.props : {},
    children: Array.isArray(node.children) ? node.children.map(normalizeNode) : [],
    events: node.events && typeof node.events === 'object' ? node.events : {},
  };
}

function normalizeData(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return { tables: [] };
  const data = raw as { tables?: unknown };
  if (!Array.isArray(data.tables)) return { ...data, tables: [] };
  return {
    ...data,
    tables: data.tables.map((t) => {
      if (!t || typeof t !== 'object') return t;
      const table = t as Record<string, unknown>;
      return {
        ...table,
        rows: Array.isArray(table.rows) ? table.rows : [],
        columns: Array.isArray(table.columns)
          ? table.columns.map((c) => ({ relationTableId: null, ...(c as Record<string, unknown>) }))
          : [],
        migration: table.migration && typeof table.migration === 'object' ? table.migration : { version: 1, steps: [] },
      };
    }),
  };
}

function normalizePages(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((p) => {
    if (!p || typeof p !== 'object') return p;
    const page = p as Record<string, unknown>;
    return {
      ...page,
      state: Array.isArray(page.state) ? page.state : [],
      titleKey: page.titleKey ?? null,
      root: normalizeNode(page.root),
    };
  });
}

function migrateV0ToV1(input: Record<string, unknown>): { value: Record<string, unknown>; details: string[] } {
  const obj: Record<string, unknown> = JSON.parse(JSON.stringify(input));
  const unknown = Object.keys(obj).filter((k) => !V0_ALLOWED.includes(k));
  if (unknown.length) {
    throw new Error(`فیلدهای ناشناخته‌ی نسخه‌ی ۰ پیدا شد و مهاجرت بی‌صدا آن‌ها را دور نمی‌ریزد: ${unknown.join('، ')}`);
  }
  const details: string[] = [];
  obj.schemaVersion = CURRENT_SCHEMA_VERSION;

  if (!obj.app) {
    const nameFa =
      (typeof obj.name === 'string' && obj.name) ||
      (typeof obj.appName === 'string' && obj.appName) ||
      'برنامه‌ی من';
    const packageId =
      (typeof obj.package === 'string' && obj.package) ||
      (typeof obj.packageId === 'string' && obj.packageId) ||
      'ir.andia.app';
    const versionName =
      typeof obj.version === 'string'
        ? obj.version
        : typeof obj.version === 'number'
          ? obj.version.toFixed(1)
          : '1.0.0';
    const versionCode = typeof obj.versionCode === 'number' ? obj.versionCode : 1;
    const legacyPages = (obj.pages ?? obj.screens) as { id?: string }[] | undefined;
    const startPageId = legacyPages?.[0]?.id ?? 'page_home';
    obj.app = { nameFa, nameEn: 'My App', packageId, versionName, versionCode, startPageId };
    delete obj.name;
    delete obj.appName;
    delete obj.package;
    delete obj.packageId;
    delete obj.version;
    delete obj.versionCode;
    details.push('نام، شناسه‌ی بسته و نسخه به بخش برنامه منتقل شد.');
  }
  if (!obj.pages) {
    if (obj.screens !== undefined) {
      obj.pages = obj.screens;
      details.push('صفحه‌های نسخه‌ی ۰ (screens) به صفحه‌های نسخه‌ی ۱ (pages) نگاشت شد.');
    }
    delete obj.screens;
  } else {
    delete obj.screens;
  }
  obj.pages = normalizePages(obj.pages);
  if (!obj.theme) {
    obj.theme = defaultTheme();
    details.push('تم پیش‌فرض Vazirmatn با رنگ‌های روشن و تاریک اضافه شد.');
  }
  if (!obj.navigation) {
    const start = (obj.app as { startPageId?: string }).startPageId ?? 'page_home';
    obj.navigation = { startPageId: start, tabs: [], drawer: [], deeplinks: [] };
    details.push('ناوبری پایه با صفحه‌ی شروع ساخته شد.');
  }
  if (!obj.data) obj.data = { tables: [] };
  obj.data = normalizeData(obj.data);
  if (!obj.logic) obj.logic = { appState: [], workflows: [], validations: [] };
  if (!obj.native) obj.native = { capabilities: [] };
  if (!obj.i18n) {
    obj.i18n = { defaultLocale: 'fa', locales: [{ code: 'fa', name: 'فارسی', dir: 'rtl' }], strings: { fa: {} } };
    details.push('زبان فارسی/RTL پیش‌فرض اضافه شد.');
  }
  if (!obj.assets) obj.assets = [];
  if (!obj.output) obj.output = { outputType: 'apk', signing: 'debug' };
  details.push('داده‌ها، متن‌ها و صفحه‌ها بی‌صدا دور ریخته نشدند.');
  return { value: obj, details };
}

function countPreserved(ir: ProjectIr): MigrationReport['preserved'] {
  const rows = ir.data.tables.reduce((sum, t) => sum + t.rows.length, 0);
  const strings = Object.values(ir.i18n.strings).reduce((sum, map) => sum + Object.keys(map).length, 0);
  return { pages: ir.pages.length, tables: ir.data.tables.length, rows, strings };
}

/**
 * مهاجرت خالص و زنجیره‌ای: هر ورودی نسخه‌ی قدیمی پشت‌سرهم به نسخه‌ی کنونی می‌رسد.
 * هیچ داده‌ای حذف نمی‌شود و ورودی خراب پیام انسانی می‌دهد.
 */
export function migrateIrValue(value: unknown): MigratedProject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('فایل پروژه ساختار درستی ندارد؛ باید یک شیء JSON باشد.');
  }
  const original = value as Record<string, unknown>;
  const fromVersion = typeof original.schemaVersion === 'number' ? original.schemaVersion : 0;
  if (fromVersion !== 0 && fromVersion !== CURRENT_SCHEMA_VERSION) {
    throw new Error(`نسخه‌ی اسکیمای IR (${fromVersion}) پشتیبانی نمی‌شود؛ نسخه‌ی مجاز ${CURRENT_SCHEMA_VERSION} است.`);
  }
  const steps: MigrationStep[] = [];
  let current: Record<string, unknown> = JSON.parse(JSON.stringify(original));
  if (fromVersion === 0) {
    const migrated = migrateV0ToV1(current);
    current = migrated.value;
    steps.push({ from: 0, to: 1, title: 'مهاجرت ۰ به ۱', details: migrated.details });
  }
  const ir = current as unknown as ProjectIr;
  const issues = validateIr(ir);
  if (issues.length) {
    throw new Error(`پروژه پس از مهاجرت سالم نیست: ${issues[0].message} (${issues[0].path})`);
  }
  const report: MigrationReport = {
    fromVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
    steps,
    preserved: countPreserved(ir),
    warnings: steps.length ? [] : ['پروژه از قبل نسخه‌ی کنونی بود و تغییری لازم نداشت.'],
  };
  return { ir, report };
}

function classify(value: Record<string, unknown>): ImportKind {
  if (value.format === 'andia-project') return 'bundle';
  if (value.format === 'andia-template' || value.format === 'andia-custom') {
    return value.format === 'andia-template' ? 'template' : 'custom';
  }
  if (value.custom && !value.app && !value.pages) return 'custom';
  if (value.app && value.pages) return 'project';
  if (Array.isArray(value.screens)) return 'project';
  if (Array.isArray(value.files) || typeof value.fileName === 'string') return 'custom';
  return 'template';
}

export function importProjectText(
  text: string,
  options: { store?: ProjectStore; currentIr?: ProjectIr } = {},
): ImportResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('فایل انتخاب‌شده JSON سالم نیست؛ راه بازیابی: فایل را دوباره از Andia صادر کن.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('فایل پروژه معتبر نیست؛ راه بازیابی: بسته‌ی سالم Andia را انتخاب کن.');
  }
  if (containsSecret(value)) {
    throw new Error('در این فایل کلید یا رمز پیدا شد؛ پروژه‌ی Andia هیچ رازی را وارد نمی‌کند.');
  }
  const obj = value as Record<string, unknown>;
  const kind = classify(obj);
  if (obj.format === 'andia-custom') {
    throw new Error('این فایل جزء سفارشی است؛ آن را از بخش کد سفارشی وارد کن.');
  }
  if (obj.exportVersion !== undefined && typeof obj.exportVersion === 'number' && obj.exportVersion > 1) {
    throw new Error('این بسته با نسخه‌ی جدیدتری ساخته شده است؛ ابتدا Andia را به‌روز کن.');
  }
  const source =
    obj.ir && typeof obj.ir === 'object' && !Array.isArray(obj.ir)
      ? (obj.ir as Record<string, unknown>)
      : obj;
  let checkpointId: string | null = null;
  if (options.store && options.currentIr) {
    const cp = options.store.saveCheckpoint(
      options.currentIr,
      `قبل از وارد کردن ${kind === 'template' ? 'قالب' : 'پروژه'}`,
      true,
    );
    checkpointId = cp.id;
  }
  const migrated = migrateIrValue(source);
  const summary = `${migrated.ir.app.nameFa}: ${migrated.report.preserved.pages} صفحه، ${migrated.report.preserved.tables} جدول، ${migrated.report.preserved.strings} متن${migrated.report.steps.length ? ' · مهاجرت انجام شد' : ''}`;
  return {
    kind: kind === 'bundle' ? 'bundle' : kind === 'template' ? 'template' : 'project',
    ir: migrated.ir,
    report: migrated.report,
    summary,
    checkpointId,
  };
}

export interface CustomImportResult {
  commands: Command[];
  summary: string;
  checkpointId: string | null;
}

/** وارد کردن جزء سفارشی یا کد از فایل با اعتبارسنجی و چک‌پوینت قبل از اعمال. */
export function importCustomText(
  text: string,
  currentIr: ProjectIr,
  store?: ProjectStore,
): CustomImportResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('فایل جزء سفارشی JSON سالم نیست.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('فایل جزء سفارشی ساختار درستی ندارد.');
  }
  if (containsSecret(value)) throw new Error('در این فایل راز پیدا شد و وارد نمی‌شود.');
  const obj = value as Record<string, unknown>;
  const rawFiles = Array.isArray(obj.files) ? obj.files : obj.file ? [obj.file] : typeof obj.fileName === 'string' ? [obj] : [];
  const files = rawFiles as unknown as CustomFile[];
  if (!files.length) throw new Error('فایل جزء سفارشی هیچ کد یا کامپوننتی ندارد.');
  const commands: Command[] = [];
  for (const f of files) {
    if (!f.id || !f.fileName || !f.code || !f.fileName.endsWith('.kt')) {
      throw new Error('کد سفارشی باید شناسه، نام فایل Kotlin و کد داشته باشد.');
    }
    commands.push({
      type: 'customCodeSet',
      file: {
        id: f.id,
        fileName: f.fileName,
        code: f.code,
        capability: f.capability ?? 'none',
        permissions: f.permissions ?? [],
        description: f.description ?? 'واردشده از فایل',
      },
    });
  }
  const components = Array.isArray(obj.components) ? (obj.components as CustomComponent[]) : [];
  for (const c of components) {
    if (!c.id || !c.name || !c.composable) throw new Error('جزء سفارشی شناسه، نام و Composable لازم دارد.');
    commands.push({ type: 'customComponentSet', component: c });
  }
  let checkpointId: string | null = null;
  if (store) {
    const cp = store.saveCheckpoint(currentIr, 'قبل از وارد کردن جزء سفارشی', true);
    checkpointId = cp.id;
  }
  // اعتبارسنجی روی نسخه‌ی موقت با Command Bus؛ چیزی روی پروژه‌ی اصلی تغییر نمی‌کند.
  const bus = new CommandBus(currentIr);
  bus.applyTransaction({ title: 'آزمایش وارد کردن جزء سفارشی', actor: 'human', commands }, { confirmed: true });
  return {
    commands,
    summary: `${files.length} فایل Kotlin و ${components.length} جزء سفارشی آماده‌ی اعمال است.`,
    checkpointId,
  };
}

export function applyCustomImport(
  text: string,
  currentIr: ProjectIr,
  store?: ProjectStore,
): { ir: ProjectIr; summary: string; checkpointId: string | null } {
  const prepared = importCustomText(text, currentIr, store);
  const bus = new CommandBus(currentIr);
  bus.applyTransaction({ title: 'وارد کردن جزء سفارشی', actor: 'human', commands: prepared.commands }, { confirmed: true });
  return { ir: bus.state, summary: prepared.summary, checkpointId: prepared.checkpointId };
}
