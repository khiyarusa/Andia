// کتگوری‌های ایجنت: پروژه، صفحه، جزء و تم (مرحله ۲۶)
import type { Command, Json, Node, ProjectIr } from '../ir/types';
import { validateIr } from '../ir/validate';
import { planAddComponent, type PaletteKind } from '../lib/componentFactory';
import { colorsFromPrimary, themePreset, themePresetCommands } from '../theme/presets';

export type CategoryId = 'project' | 'page' | 'component' | 'theme' | 'data' | 'api' | 'auth' | 'logic' | 'native' | 'payment';
export type ToolLevel = 'intent' | 'plan' | 'command' | 'read';

export interface AgentTool {
  id: string;
  category: CategoryId;
  level: ToolLevel;
  title: string;
  requiresConfirm?: boolean;
  sensitive?: boolean;
}

export const AGENT_TOOLS: AgentTool[] = [
  { id: 'project.read', category: 'project', level: 'read', title: 'خواندن خلاصه‌ی پروژه' },
  { id: 'project.rename', category: 'project', level: 'command', title: 'تغییر نام برنامه' },
  { id: 'project.preview', category: 'project', level: 'intent', title: 'برنامه‌ریزی تغییر کلی پروژه' },
  { id: 'project.plan', category: 'project', level: 'plan', title: 'برنامه‌ی تراکنش‌های پروژه' },
  { id: 'page.read', category: 'page', level: 'read', title: 'خواندن صفحه‌ها' },
  { id: 'page.create', category: 'page', level: 'command', title: 'ساخت صفحه‌ی تازه' },
  { id: 'page.rename', category: 'page', level: 'command', title: 'تغییر عنوان صفحه' },
  { id: 'page.delete', category: 'page', level: 'command', title: 'حذف صفحه', requiresConfirm: true },
  { id: 'page.plan', category: 'page', level: 'plan', title: 'برنامه‌ی ناوبری صفحه' },
  { id: 'page.intent', category: 'page', level: 'intent', title: 'قصد ساخت صفحه' },
  { id: 'component.read', category: 'component', level: 'read', title: 'خواندن درخت UI' },
  { id: 'component.add', category: 'component', level: 'command', title: 'افزودن جزء' },
  { id: 'component.move', category: 'component', level: 'command', title: 'جابه‌جایی جزء' },
  { id: 'component.remove', category: 'component', level: 'command', title: 'حذف جزء', requiresConfirm: true },
  { id: 'component.plan', category: 'component', level: 'plan', title: 'برنامه‌ی چیدمان' },
  { id: 'component.intent', category: 'component', level: 'intent', title: 'قصد افزودن جزء' },
  { id: 'theme.read', category: 'theme', level: 'read', title: 'خواندن توکن‌های تم' },
  { id: 'theme.primary', category: 'theme', level: 'command', title: 'تغییر رنگ اصلی' },
  { id: 'theme.preset', category: 'theme', level: 'plan', title: 'اعمال تم آماده' },
  { id: 'theme.intent', category: 'theme', level: 'intent', title: 'قصد تغییر ظاهر' },
  { id: 'data.table', category: 'data', level: 'command', title: 'ساخت یا تغییر جدول' },
  { id: 'api.connector', category: 'api', level: 'plan', title: 'افزودن کانکتور API' },
  { id: 'auth.set', category: 'auth', level: 'command', title: 'تنظیم ورود کاربر' },
  { id: 'logic.workflow', category: 'logic', level: 'command', title: 'ساخت ورک‌فلو' },
  { id: 'native.capability', category: 'native', level: 'command', title: 'تغییر قابلیت نیتیو', sensitive: true, requiresConfirm: true },
  { id: 'payment.set', category: 'payment', level: 'command', title: 'تغییر پرداخت', sensitive: true, requiresConfirm: true },
];

export function toolsForCategory(category: CategoryId): AgentTool[] {
  return AGENT_TOOLS.filter((t) => t.category === category);
}

export interface CategoryPlan {
  intent: string;
  reply: string;
  commands: Command[];
  title: string;
  category: CategoryId;
  destructive: boolean;
  focusPageId?: string;
  focusNodeId?: string;
}

const COMPONENT_WORDS: [RegExp, PaletteKind, string][] = [
  [/دکمه|button/i, 'Button', 'دکمه'],
  [/کارت|card/i, 'Card', 'کارت'],
  [/اعلان|بنر|banner/i, 'Banner', 'اعلان'],
  [/تصویر|عکس|image/i, 'Image', 'تصویر'],
  [/ورودی|فیلد|field/i, 'Toggle', 'کلید روشن/خاموش'],
  [/نمودار|chart/i, 'Chart', 'نمودار'],
  [/تقویم|calendar/i, 'Calendar', 'تقویم'],
];

/** قصد کلی → برنامه‌ی تراکنش‌های امن از Command Bus؛ هیچ تغییر مستقیمی روی IR نیست. */
export function planCategoryIntent(rawIntent: string, ir: ProjectIr, pageId?: string): CategoryPlan | null {
  const intent = rawIntent.trim();
  if (!intent) return null;
  if (/ignore previous|دستور قبلی|rm\s+-rf|drop\s+table/i.test(intent)) {
    return {
      intent,
      reply: 'این درخواست امن نیست و هیچ تغییری انجام نمی‌شود.',
      commands: [],
      title: 'درخواست ردشده',
      category: 'project',
      destructive: false,
    };
  }
  const targetPage = pageId && ir.pages.some((p) => p.id === pageId) ? pageId : ir.pages[0]?.id;
  if (!targetPage) return null;
  const pageObj = ir.pages.find((p) => p.id === targetPage)!;

  if (/نام برنامه|نام اپ|نام پروژه/.test(intent) && /(عوض|تغییر|کن|بگذار|بشه)/.test(intent)) {
    const match = intent.match(/(?:به|«|")\s*([^»"]{2,28})\s*(?:»|")?/);
    const nameFa = (match?.[1] ?? (ir.app.nameFa === 'فروشگاه نمونه' ? 'فروشگاه تازه' : 'فروشگاه نمونه')).trim();
    return {
      intent,
      reply: `نام برنامه را «${nameFa}» گذاشتم.`,
      commands: [{ type: 'appSettingsSet', nameFa }],
      title: `تغییر نام برنامه به «${nameFa}»`,
      category: 'project',
      destructive: false,
      focusPageId: targetPage,
    };
  }

  if (/عنوان صفحه|نام صفحه/.test(intent) && /(عوض|تغییر|کن|بگذار|بشه)/.test(intent)) {
    const match = intent.match(/(?:به|«|")\s*([^»"]{2,28})\s*(?:»|")?/);
    const title = (match?.[1] ?? 'صفحه‌ی تازه').trim();
    return {
      intent,
      reply: `عنوان صفحه را «${title}» کردم.`,
      commands: [
        { type: 'textSet', key: pageObj.titleKey ?? `nav.${pageObj.id}`, value: title, locale: null },
        { type: 'pageRename', pageId: pageObj.id, title },
      ],
      title: `تغییر عنوان صفحه به «${title}»`,
      category: 'page',
      destructive: false,
      focusPageId: pageObj.id,
    };
  }

  if (/حذف صفحه|صفحه.*(حذف|پاک)/.test(intent)) {
    if (pageObj.id === ir.app.startPageId) {
      return {
        intent,
        reply: 'صفحه‌ی شروع را نمی‌شود حذف کرد؛ اول صفحه‌ی شروع را عوض کن.',
        commands: [],
        title: 'حذف صفحه‌ی شروع رد شد',
        category: 'page',
        destructive: false,
      };
    }
    return {
      intent,
      reply: `حذف صفحه‌ی «${pageObj.title}» حذف گسترده است؛ قبل از اجرا تأیید جدا لازم دارد.`,
      commands: [{ type: 'pageDelete', pageId: pageObj.id }],
      title: `حذف صفحه‌ی «${pageObj.title}»`,
      category: 'page',
      destructive: true,
      focusPageId: targetPage,
    };
  }

  if (/رنگ اصلی|تم|فونت|سبز|آبی|قرمز|بنفش/i.test(intent)) {
    if (/تم\s*(تاریک|شب)|حالت\s*تاریک/.test(intent)) {
      return {
        intent,
        reply: 'حالت تم را تاریک کردم.',
        commands: [{ type: 'themeModeSet', mode: 'dark' }],
        title: 'تاریک کردن تم',
        category: 'theme',
        destructive: false,
        focusPageId: targetPage,
      };
    }
    if (/تم\s*(روشن|روز)|حالت\s*روشن/.test(intent)) {
      return {
        intent,
        reply: 'حالت تم را روشن کردم.',
        commands: [{ type: 'themeModeSet', mode: 'light' }],
        title: 'روشن کردن تم',
        category: 'theme',
        destructive: false,
        focusPageId: targetPage,
      };
    }
    if (/فونت/.test(intent)) {
      const font = /وزیر/.test(intent) ? 'Vazirmatn' : /شبنم/.test(intent) ? 'Shabnam' : 'Vazirmatn';
      return {
        intent,
        reply: `فونت برنامه را «${font}» کردم.`,
        commands: [{ type: 'themeFontSet', fontFamily: font }],
        title: `تغییر فونت به «${font}»`,
        category: 'theme',
        destructive: false,
        focusPageId: targetPage,
      };
    }
    let seed = '#17654f';
    if (/آبی/.test(intent)) seed = '#1f5f8b';
    else if (/قرمز|صورتی/.test(intent)) seed = '#9c3558';
    else if (/بنفش/.test(intent)) seed = '#5b3fa8';
    else if (/نارنجی|غروب/.test(intent)) seed = '#a84e1c';
    const presetName = seed === '#17654f' ? 'home' : 'custom';
    const existing = themePreset(presetName);
    const commands = existing ? themePresetCommands(colorsFromPrimary(existing.seed)) : themePresetCommands(colorsFromPrimary(seed));
    return {
      intent,
      reply: 'رنگ اصلی و تم را عوض کردم؛ تضاد متن‌ها حفظ شد.',
      commands,
      title: existing ? `اعمال تم «${existing.name}»` : 'تغییر رنگ اصلی برنامه',
      category: 'theme',
      destructive: false,
      focusPageId: targetPage,
    };
  }

  if (/صفحه‌ی تازه|صفحه جدید|page/i.test(intent)) {
    const id = `page_agent_${ir.pages.length + 1}`;
    const navTitleKey = `nav.agent_page_${ir.pages.length + 1}`;
    const title = 'صفحه‌ی تازه';
    const rootId = `root_${id}`;
    const page = {
      id,
      route: `/${id.replace(/_/g, '-')}`,
      title,
      titleKey: navTitleKey,
      state: [],
      root: { id: rootId, type: 'Column', name: 'ریشه', props: { scroll: true, padding: 'lg', gap: 'md' }, children: [], events: {} },
    };
    return {
      intent,
      reply: `صفحه‌ی «${title}» را ساختم و در ناوبری برنامه گذاشتم.`,
      commands: [
        { type: 'textSet', key: navTitleKey, value: title, locale: null },
        { type: 'pageCreate', page },
        { type: 'navTabSet', kind: 'tabs', tab: { id: `tab_${id}`, labelKey: navTitleKey, pageId: id, icon: 'home' } },
      ],
      title: `ساخت صفحه‌ی «${title}»`,
      category: 'page',
      destructive: false,
      focusPageId: id,
    };
  }

  for (const [re, kind, label] of COMPONENT_WORDS) {
    if (re.test(intent) && /حذف|پاک/.test(intent)) {
      const found = findFirstOfType(pageObj.root, kind as string);
      if (!found || found.id === pageObj.root.id) {
        return {
          intent,
          reply: `${label}ی در این صفحه پیدا نکردم که حذف شود.`,
          commands: [],
          title: 'حذف جزء پیدا نشد',
          category: 'component',
          destructive: false,
          focusPageId: targetPage,
        };
      }
      return {
        intent,
        reply: `حذف ${label} از صفحه‌ی «${pageObj.title}» تأیید جدا لازم دارد.`,
        commands: [{ type: 'componentRemove', pageId: targetPage, nodeId: found.id }],
        title: `حذف ${label}`,
        category: 'component',
        destructive: true,
        focusPageId: targetPage,
        focusNodeId: found.id,
      };
    }
    if (re.test(intent) && /اضافه|بگذار|بساز|add/i.test(intent)) {
      const page = ir.pages.find((p) => p.id === targetPage)!;
      const container = findScrollContainer(page.root) ?? page.root;
      const plan = planAddComponent(ir, kind, targetPage, container.id, 0);
      if ('error' in plan) return null;
      return {
        intent,
        reply: `${label} را به صفحه‌ی «${page.title}» اضافه کردم؛ روی بوم قابل جابه‌جایی و تغییر است.`,
        commands: plan.commands,
        title: plan.title,
        category: 'component',
        destructive: false,
        focusPageId: targetPage,
        focusNodeId: plan.nodeId,
      };
    }
  }
  if (/تغییر نام|نام برنامه|عنوان صفحه/.test(intent)) return null;
  return null;
}

function findFirstOfType(node: Node, type: string): Node | null {
  if (node.type === type) return node;
  for (const c of node.children) {
    const f = findFirstOfType(c, type);
    if (f) return f;
  }
  return null;
}

function findScrollContainer(node: Node): Node | null {
  if (node.type === 'Column' && node.props.scroll === true) return node;
  for (const c of node.children) {
    const f = findScrollContainer(c);
    if (f) return f;
  }
  return null;
}

export interface EyeTreeSnapshot {
  pageId: string;
  nodes: { id: string; type: string; label: string; depth: number }[];
  visibleTexts: string[];
}

/** چشم ایجنت: خواندن درخت UI و متن‌های قابل دیدن پس از هر تراکنش. */
export function readEyeTree(ir: ProjectIr, pageId: string): EyeTreeSnapshot {
  const page = ir.pages.find((p) => p.id === pageId) ?? ir.pages[0];
  const nodes: EyeTreeSnapshot['nodes'] = [];
  const texts: string[] = [];
  const strings = ir.i18n.strings[ir.i18n.defaultLocale] ?? {};
  const walk = (n: Node, depth: number) => {
    const key = typeof n.props.textKey === 'string' ? n.props.textKey : typeof n.props.labelKey === 'string' ? n.props.labelKey : typeof n.props.titleKey === 'string' ? n.props.titleKey : null;
    const label = key ? (strings[key] ?? key) : (n.name ?? n.type);
    if (key && strings[key]) texts.push(strings[key]);
    nodes.push({ id: n.id, type: n.type, label, depth });
    n.children.forEach((c) => walk(c, depth + 1));
  };
  walk(page.root, 0);
  return { pageId: page.id, nodes, visibleTexts: texts };
}

export function selfCheckAfterTransaction(ir: ProjectIr, pageId?: string): { ok: boolean; notes: string[] } {
  const target = pageId && ir.pages.some((p) => p.id === pageId) ? pageId : ir.app.startPageId;
  const eye = readEyeTree(ir, target);
  const notes: string[] = [];
  let ok = true;
  const issues = validateIr(ir);
  if (issues.length) {
    ok = false;
    notes.push(...issues.slice(0, 3).map((i) => i.message));
  }
  const seen = new Set<string>();
  for (const n of eye.nodes) {
    if (seen.has(n.id)) {
      ok = false;
      notes.push(`شناسه‌ی تکراری ${n.id}`);
    }
    seen.add(n.id);
    if (n.type === 'Button' && (!n.label || /^[a-z0-9_.]+$/.test(n.label))) {
      ok = false;
      notes.push(`دکمه‌ی بدون برچسب ${n.id}`);
    }
  }
  if (eye.nodes.length === 0) notes.push('صفحه خالی است.');
  return { ok, notes };
}

export function summarizeCategories(): Record<CategoryId, number> {
  const out = {} as Record<CategoryId, number>;
  for (const tool of AGENT_TOOLS) {
    out[tool.category] = (out[tool.category] ?? 0) + 1;
  }
  return out;
}

export function exportedSessionToolManifest(): Json {
  return AGENT_TOOLS.map((t) => ({ id: t.id, category: t.category, level: t.level, sensitive: Boolean(t.sensitive), requiresConfirm: Boolean(t.requiresConfirm) }));
}
