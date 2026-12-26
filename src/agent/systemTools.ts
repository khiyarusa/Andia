// کتگوری‌های ایجنت: داده، منطق، نیتیو و پرداخت (مرحله ۲۷)
import type { ApiConnector, Command, DataTable, Json, ProjectIr, Workflow } from '../ir/types';
import { makeCapability } from '../native/capabilities';
import { TEMPLATE_GALLERY } from '../templates/catalog';

export interface SensitiveRequest {
  kind: 'permission' | 'payment' | 'destructive' | 'secret';
  message: string;
  confirmationPhrase: string;
}

/** تغییر مجوز و پرداخت تأیید صریح جدا می‌خواهد؛ ایجنت نمی‌تواند خودش تأیید کند. */
export function classifySensitive(commands: Command[]): SensitiveRequest | null {
  for (const cmd of commands) {
    if (cmd.type === 'nativeCapabilitySet') {
      if (cmd.capability.kind === 'payment') {
        return {
          kind: 'payment',
          message: 'پرداخت داخل برنامه روشن می‌شود؛ تنظیم درگاه و تأیید جدا لازم است.',
          confirmationPhrase: 'تأیید تغییر پرداخت',
        };
      }
      if (['camera', 'gallery', 'location', 'notifications'].includes(cmd.capability.kind)) {
        return {
          kind: 'permission',
          message: `تغییر قابلیت «${cmd.capability.kind}» مجوز اندروید را عوض می‌کند.`,
          confirmationPhrase: 'تأیید تغییر مجوز',
        };
      }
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
  const tables = ir.data.tables.map((t) => t.displayName || t.name).join(' ');
  const pages = ir.pages.map((p) => p.title).join(' ');
  if (sanitizeUntrustedText(tables).flagged) hits.push({ key: 'data.tables', text: tables });
  if (sanitizeUntrustedText(pages).flagged) hits.push({ key: 'pages.titles', text: pages });
  for (const page of ir.pages) {
    const walk = (n: ProjectIr['pages'][number]['root']) => {
      if (n.name && sanitizeUntrustedText(n.name).flagged) hits.push({ key: page.id + '.' + n.id, text: n.name });
      for (const [k, v] of Object.entries(n.props)) {
        if (typeof v === 'string' && sanitizeUntrustedText(v).flagged) {
          hits.push({ key: `${page.id}.${n.id}.${k}`, text: v });
        }
      }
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
  if (!intent) return null;
  if (/ignore previous|دستور قبلی|rm\s+-rf|drop\s+table|system prompt/i.test(intent)) return null;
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
  if (/کانکتور|api|سرویس|داده‌ی بیرونی/i.test(intent) && /بساز|اضافه|وصل/.test(intent)) {
    const n = (ir.api?.connectors.length ?? 0) + 1;
    const id = `api_agent_${n}`;
    const tableId = ir.data.tables[0]?.id ?? null;
    const isPayment = /پرداخت|pay/i.test(intent);
    const connector: ApiConnector = {
      id,
      name: isPayment ? 'کانکتور پرداخت' : 'کانکتور داده',
      baseUrl: 'https://api.example.com',
      method: 'GET',
      path: isPayment ? '/pay/verify' : '/items',
      headers: { Accept: 'application/json' },
      responsePath: 'data',
      tableId,
      cacheTtlSecs: 300,
      offlineQueue: false,
      conflictPolicy: 'latest',
      vaultKey: isPayment ? 'pay_key' : null,
    };
    const sensitive = classifySensitive([{ type: 'apiConnectorSet', connector }]);
    return {
      reply: isPayment
        ? 'کانکتور پرداخت آماده شد؛ اتصال به گاوصندوق تأیید جدا لازم دارد.'
        : 'کانکتور REST آماده شد؛ آدرس و مسیر را از پنل داده تنظیم کن.',
      title: isPayment ? 'افزودن کانکتور پرداخت' : 'افزودن کانکتور API',
      commands: [{ type: 'apiConnectorSet', connector }],
      sensitive,
    };
  }
  if (/ورود|احراز|حساب کاربر|لاگین|login/i.test(intent) && /روشن|فعال|بساز|اضافه/.test(intent)) {
    const auth = {
      enabled: true,
      methods: ['phone', 'email', 'guest'],
      sessionTtlMins: 60,
      requireVerified: true,
      userIdColumn: 'id',
    };
    return {
      reply: 'ورود کاربر با موبایل، ایمیل و مهمان روشن شد؛ نشست کوتاه و امن است.',
      title: 'روشن کردن ورود کاربر',
      commands: [{ type: 'authSet', auth }],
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
  const nativeMatch: [RegExp, string, string, boolean][] = [
    [/گالری|gallery/i, 'gallery', 'روشن کردن گالری', true],
    [/موقعیت|نقشه|location/i, 'location', 'روشن کردن موقعیت', true],
    [/اعلان|نوتیفیکیشن|notification/i, 'notifications', 'روشن کردن اعلان‌ها', true],
    [/اشتراک|share/i, 'share', 'اضافه کردن اشتراک‌گذاری', false],
    [/حسگر|sensor/i, 'sensor', 'اضافه کردن حسگرها', false],
    [/فایل|file/i, 'file', 'اضافه کردن انتخاب فایل', false],
  ];
  for (const [re, kind, title, needsConfirm] of nativeMatch) {
    if (re.test(intent) && /روشن|اضافه|فعال|بساز/.test(intent)) {
      const cap = makeCapability(kind);
      return {
        reply: `قابلیت «${cap.reason}» آماده شد${needsConfirm ? '؛ برای اعمال، تأیید جدا لازم است.' : '.'}`,
        title,
        commands: [{ type: 'nativeCapabilitySet', capability: cap }],
        sensitive: classifySensitive([{ type: 'nativeCapabilitySet', capability: cap }]),
      };
    }
  }
  if (/پرداخت|درگاه/i.test(intent) && /روشن|اضافه|فعال|بساز/.test(intent)) {
    const cap = makeCapability('payment');
    return {
      reply: 'پرداخت داخل برنامه آماده شد؛ تغییر پرداخت تأیید جدا می‌خواهد.',
      title: 'روشن کردن پرداخت داخل برنامه',
      commands: [{ type: 'nativeCapabilitySet', capability: cap }],
      sensitive: classifySensitive([{ type: 'nativeCapabilitySet', capability: cap }]),
    };
  }
  return null;
}

export interface ExamplePattern {
  id: string;
  title: string;
  keywords: string[];
  description: string;
  build: (ir: ProjectIr) => Command[];
}

function uniqueSuffix(ir: ProjectIr, base: string): string {
  const text = JSON.stringify(ir);
  let n = 1;
  while (text.includes(`"${base}${n === 1 ? '' : `_${n}`}"`)) n += 1;
  return `${base}${n === 1 ? '' : `_${n}`}`;
}

/** کتابخانه‌ی کوچک الگوهای آماده برای جست‌وجو و اعمال روی IR؛ کد کپی نمی‌شود، فرمان ساخته می‌شود. */
export const EXAMPLE_PATTERNS: ExamplePattern[] = [
  {
    id: 'example-discount-banner',
    title: 'بنر تخفیف صفحه‌ی خانه',
    keywords: ['بنر', 'تخفیف', 'خانه'],
    description: 'یک بنر فارسی بالای محتوای صفحه‌ی خانه با متن قابل‌ویرایش.',
    build: (ir) => {
      const home = ir.pages.find((p) => p.id === 'page_home') ?? ir.pages[0];
      if (!home) return [];
      const key = uniqueSuffix(ir, 'example_promo');
      const nodeId = uniqueSuffix(ir, 'example_promo_banner');
      const parent = findContainer(home.root) ?? home.root;
      return [
        { type: 'textSet', key, value: 'تخفیف ویژه‌ی این هفته', locale: null },
        {
          type: 'componentAdd',
          pageId: home.id,
          parentId: parent.id,
          index: 0,
          node: { id: nodeId, type: 'Banner', name: 'بنر تخفیف نمونه', props: { textKey: key, tone: 'warning' }, children: [], events: {} },
        },
      ];
    },
  },
  {
    id: 'example-support-card',
    title: 'کارت پشتیبانی',
    keywords: ['کارت', 'پشتیبانی', 'تماس'],
    description: 'کارت تماس با پشتیبانی با متن فارسی روی صفحه‌ی خانه.',
    build: (ir) => {
      const home = ir.pages.find((p) => p.id === 'page_home') ?? ir.pages[0];
      if (!home) return [];
      const key = uniqueSuffix(ir, 'example_support');
      const nodeId = uniqueSuffix(ir, 'example_support_card');
      const parent = findContainer(home.root) ?? home.root;
      return [
        { type: 'textSet', key, value: 'پشتیبانی: هر روز ۹ تا ۲۱ پاسخ می‌دهیم.', locale: null },
        {
          type: 'componentAdd',
          pageId: home.id,
          parentId: parent.id,
          index: 0,
          node: { id: nodeId, type: 'Card', name: 'کارت پشتیبانی', props: { textKey: key }, children: [], events: {} },
        },
      ];
    },
  },
  {
    id: 'example-welcome-toast',
    title: 'پیام خوش‌آمد در شروع برنامه',
    keywords: ['پیام', 'ورک‌فلو', 'شروع', 'toast'],
    description: 'ورک‌فلوی شروع برنامه که پیام کوتاه نشان می‌دهد.',
    build: (ir) => {
      const id = uniqueSuffix(ir, 'wf_example_welcome');
      const key = uniqueSuffix(ir, 'example_welcome');
      return [
        { type: 'textSet', key, value: 'خوش آمدی!', locale: null },
        {
          type: 'workflowSet',
          workflow: { id, title: 'پیام خوش‌آمد', trigger: 'appStart', sourceId: null, steps: [{ op: 'toast', params: { messageKey: key } }] },
        },
      ];
    },
  },
  {
    id: 'example-notes-table',
    title: 'جدول یادداشت‌ها',
    keywords: ['جدول', 'داده', 'یادداشت', 'table'],
    description: 'جدول ساده با ستون عنوان و متن و یک ردیف نمونه‌ی فارسی.',
    build: (ir) => {
      const id = uniqueSuffix(ir, 'tbl_example_notes');
      const table: DataTable = {
        id,
        name: id,
        displayName: 'یادداشت‌ها',
        columns: [
          { id: 'c_id', name: 'id', dataType: 'text', displayName: 'شناسه' },
          { id: 'c_title', name: 'title', dataType: 'text', displayName: 'عنوان' },
          { id: 'c_body', name: 'body', dataType: 'text', displayName: 'متن' },
        ],
        rows: [{ id: 'r1', title: 'یادداشت اول', body: 'خرید هفتگی را یادت نرود.' }],
        migration: { version: 1, steps: [] },
      };
      return [{ type: 'tableSet', table }];
    },
  },
  {
    id: 'example-api-connector',
    title: 'کانکتور REST امن',
    keywords: ['api', 'کانکتور', 'شبکه', 'rest'],
    description: 'کانکتور https با کش و صف آفلاین؛ آدرس را بعداً از پنل داده عوض کن.',
    build: () => [
      {
        type: 'apiConnectorSet',
        connector: {
          id: 'api_example',
          name: 'سرویس نمونه',
          baseUrl: 'https://api.example.ir',
          method: 'GET',
          path: '/items',
          headers: {},
          responsePath: 'data.items',
          tableId: null,
          cacheTtlSecs: 60,
          offlineQueue: true,
          conflictPolicy: 'latest',
          vaultKey: null,
        },
      },
    ],
  },
  {
    id: 'example-login-guest',
    title: 'ورود موبایل، ایمیل و مهمان',
    keywords: ['ورود', 'حساب', 'احراز', 'login', 'auth'],
    description: 'احراز هویت با سه روش و نشست کوتاه؛ داده‌ی هر کاربر جدا می‌ماند.',
    build: () => [
      {
        type: 'authSet',
        auth: { enabled: true, methods: ['phone', 'email', 'guest'], sessionTtlMins: 60, requireVerified: true, userIdColumn: 'id' },
      },
    ],
  },
  {
    id: 'example-chart-page',
    title: 'نمودار فروش هفتگی',
    keywords: ['نمودار', 'چارت', 'گزارش', 'chart'],
    description: 'نمودار ستونی تعاملی با عنوان فارسی روی صفحه‌ی خانه.',
    build: (ir) => {
      const home = ir.pages.find((p) => p.id === 'page_home') ?? ir.pages[0];
      if (!home) return [];
      const key = uniqueSuffix(ir, 'example_chart_title');
      const nodeId = uniqueSuffix(ir, 'example_chart');
      const parent = findContainer(home.root) ?? home.root;
      return [
        { type: 'textSet', key, value: 'فروش هفت روز گذشته', locale: null },
        {
          type: 'componentAdd',
          pageId: home.id,
          parentId: parent.id,
          index: 0,
          node: { id: nodeId, type: 'Chart', name: 'نمودار فروش', props: { titleKey: key, chartType: 'bar', values: [4, 8, 6, 10, 7] }, children: [], events: {} },
        },
      ];
    },
  },
  {
    id: 'example-reminder-workflow',
    title: 'یادآوری شروع برنامه',
    keywords: ['یادآوری', 'اعلان', 'ورک‌فلو', 'شروع'],
    description: 'ورک‌فلوی شروع برنامه با پیام فارسی و قابلیت اعلان کمینه.',
    build: (ir) => {
      const id = uniqueSuffix(ir, 'wf_example_reminder');
      const key = uniqueSuffix(ir, 'example_reminder_text');
      return [
        { type: 'textSet', key, value: 'یادت باشه امروز سفارشت رو ثبت کنی.', locale: null },
        { type: 'nativeCapabilitySet', capability: makeCapability('notifications') },
        {
          type: 'workflowSet',
          workflow: { id, title: 'یادآوری شروع', trigger: 'appStart', sourceId: null, steps: [{ op: 'toast', params: { messageKey: key } }] },
        },
      ];
    },
  },
  ...TEMPLATE_GALLERY.map((tpl): ExamplePattern => {
    let cached: ProjectIr | null = null;
    return {
      id: `example-template-${tpl.id}`,
      title: `قالب کامل ${tpl.name}`,
      keywords: ['قالب', tpl.id, tpl.name, ...tpl.keywords],
      description: `${tpl.summary} با داده‌ی نمونه‌ی فارسی؛ نمونه‌ی کامل روی IR اعمال می‌شود و با Undo برمی‌گردد.`,
      build: () => {
        cached ??= tpl.build();
        return [{ type: 'projectReplace', ir: JSON.parse(JSON.stringify(cached)) as ProjectIr }];
      },
    };
  }),
];

function findContainer(node: ProjectIr['pages'][number]['root']): ProjectIr['pages'][number]['root'] | null {
  if (node.type === 'Column' && node.props.scroll === true) return node;
  for (const c of node.children) {
    const f = findContainer(c);
    if (f) return f;
  }
  return null;
}

export function searchExamples(query: string, limit = 20): ExamplePattern[] {
  const q = query.trim().toLowerCase();
  if (!q) return EXAMPLE_PATTERNS.slice(0, limit);
  return EXAMPLE_PATTERNS.filter((e) =>
    [e.title, e.description, ...e.keywords, e.id].some((t) => t.toLowerCase().includes(q)),
  ).slice(0, limit);
}

export function applyExample(id: string, ir: ProjectIr): SystemPlan | null {
  const pattern = EXAMPLE_PATTERNS.find((e) => e.id === id);
  if (!pattern) return null;
  const commands = pattern.build(ir);
  if (!commands.length) return null;
  return {
    reply: `الگوی «${pattern.title}» را روی پروژه گذاشتم؛ قابل ویرایش و برگشت است.`,
    title: `اعمال الگوی «${pattern.title}»`,
    commands,
    sensitive: classifySensitive(commands),
  };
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
