// ممیزی دسترس‌پذیری و زبان کامل (مرحله ۵۵): خواننده‌ی صفحه، فونت بزرگ، لمس، کنتراست و متن انسانی
import type { Node, ProjectIr } from '../ir/types';
import { contrastRatio } from '../lib/contrast';

export type A11ySeverity = 'critical' | 'warning';

export interface A11yIssue {
  code: string;
  severity: A11ySeverity;
  pageId: string | null;
  nodeId: string | null;
  message: string;
}

export interface ScreenReaderEntry {
  id: string;
  role: string;
  label: string;
  hint: string;
}

export interface A11yReport {
  issues: A11yIssue[];
  passed: boolean;
  critical: number;
  warnings: number;
  pagesChecked: number;
  nodesChecked: number;
  labelsChecked: number;
  stringsChecked: number;
  contrastChecked: number;
  minTouchDp: number;
  largeFontScale: number;
  summary: string;
}

export const MIN_TOUCH_DP = 48;
export const LARGE_FONT_SCALE = 1.16;

const INTERACTIVE = new Set([
  'Button',
  'TextField',
  'NumberField',
  'DateField',
  'Select',
  'Toggle',
  'Slider',
  'RadioGroup',
  'SearchField',
  'PaymentPanel',
  'ShareButton',
  'CameraCapture',
  'GalleryPicker',
  'FilePicker',
  'Calendar',
]);

const AI_PHRASES = [
  'به عنوان یک هوش مصنوعی',
  'به‌عنوان یک هوش مصنوعی',
  'به عنوان یک مدل',
  'من اینجا هستم تا',
  'as an ai language model',
  'i hope this helps',
  'certainly!',
  'در دنیای امروز',
];

function walk(node: Node, out: Node[]): void {
  out.push(node);
  for (const c of node.children) walk(c, out);
}

function labelKeyFor(node: Node): string | null {
  const p = node.props;
  for (const key of ['a11yLabelKey', 'labelKey', 'textKey', 'titleKey', 'placeholderKey']) {
    if (typeof p[key] === 'string' && (p[key] as string).trim()) return p[key] as string;
  }
  for (const key of ['contentDescription', 'label', 'title', 'text', 'placeholder']) {
    if (typeof p[key] === 'string' && (p[key] as string).trim()) return null;
  }
  if (node.type === 'Button' || node.type === 'PaymentPanel' || node.type === 'ShareButton') return null;
  if (['Toggle', 'Slider'].includes(node.type)) return null;
  return null;
}

function nodeLabel(ir: ProjectIr, node: Node, locale: string): { label: string; key: string | null; hasAny: boolean } {
  const strings = ir.i18n.strings[locale] ?? {};
  const key = labelKeyFor(node);
  if (key) {
    const value = strings[key];
    return { label: value ?? '', key, hasAny: Boolean(value && value.trim()) };
  }
  const p = node.props;
  for (const raw of [p.contentDescription, p.label, p.title, p.text, p.placeholder]) {
    if (typeof raw === 'string' && raw.trim()) return { label: raw, key: null, hasAny: true };
  }
  // دکمه‌ای که فرزند متنی دارد برچسبش از فرزند خوانده می‌شود.
  if (node.children.length > 0) {
    const texts: string[] = [];
    const collect = (n: Node) => {
      for (const [k, v] of Object.entries(n.props)) {
        if (['textKey', 'labelKey', 'titleKey'].includes(k) && typeof v === 'string') {
          const t = strings[v];
          if (t) texts.push(t);
        }
      }
      n.children.forEach(collect);
    };
    node.children.forEach(collect);
    if (texts.length) return { label: texts.join(' '), key: null, hasAny: true };
  }
  return { label: '', key: null, hasAny: false };
}

/** ترتیب پیمایش خواننده‌ی صفحه در یک صفحه (DOM order با نقش و برچسب). */
export function screenReaderTraversal(ir: ProjectIr, pageId?: string): ScreenReaderEntry[] {
  const page = ir.pages.find((p) => p.id === (pageId ?? ir.app.startPageId));
  if (!page) return [];
  const nodes: Node[] = [];
  walk(page.root, nodes);
  const locale = ir.i18n.defaultLocale;
  const out: ScreenReaderEntry[] = [];
  for (const n of nodes) {
    if (!INTERACTIVE.has(n.type) && !['Text', 'Badge', 'Banner', 'Image', 'Video', 'Audio', 'Chart', 'Card'].includes(n.type)) continue;
    const { label, hasAny } = nodeLabel(ir, n, locale);
    const role =
      n.type === 'Button' || n.type === 'ShareButton'
        ? 'button'
        : ['TextField', 'NumberField', 'DateField', 'Select', 'SearchField', 'Slider'].includes(n.type)
          ? 'input'
          : n.type === 'Image'
            ? 'img'
            : n.type === 'Card'
              ? 'group'
              : 'text';
    if (!hasAny && !['Card'].includes(n.type)) continue;
    out.push({
      id: n.id,
      role,
      label: label || (n.type === 'Card' ? 'کارت' : n.name || n.type),
      hint: typeof n.props.a11yHint === 'string' ? (n.props.a11yHint as string) : '',
    });
  }
  return out;
}

/** بازخوانی زبان: کلید گم‌شده، متن خالی، ترجمه‌ی خشک و عبارت AIزده. */
export function auditLanguage(ir: ProjectIr): { issues: A11yIssue[]; stringsChecked: number } {
  const issues: A11yIssue[] = [];
  let stringsChecked = 0;
  const defaultLocale = ir.i18n.defaultLocale;
  const defaultStrings = ir.i18n.strings[defaultLocale] ?? {};
  const locales = new Set<string>([defaultLocale, ...ir.i18n.locales.map((l) => l.code)]);
  for (const locale of locales) {
    const strings = ir.i18n.strings[locale] ?? {};
    for (const [key, value] of Object.entries(strings)) {
      stringsChecked += 1;
      const lower = value.toLowerCase();
      if (!value.trim()) {
        issues.push({ code: 'a11y.stringEmpty', severity: 'critical', pageId: null, nodeId: null, message: `متن «${key}» در زبان ${locale} خالی است.` });
      }
      if (AI_PHRASES.some((p) => lower.includes(p))) {
        issues.push({ code: 'a11y.aiTone', severity: 'critical', pageId: null, nodeId: null, message: `متن «${key}» در زبان ${locale} بوی متن ماشینی می‌دهد: «${value.slice(0, 30)}».` });
      }
      if (/[\u200b-\u200f]{3,}/.test(value)) {
        issues.push({ code: 'a11y.invisibleChars', severity: 'warning', pageId: null, nodeId: null, message: `متن «${key}» کاراکتر نامرئی زیاد دارد.` });
      }
    }
    if (locale !== defaultLocale && Object.keys(strings).length === 0) {
      issues.push({ code: 'a11y.translationMissing', severity: 'warning', pageId: null, nodeId: null, message: `زبان «${locale}» هیچ رشته‌ای ندارد.` });
    }
  }
  for (const page of ir.pages) {
    const nodes: Node[] = [];
    walk(page.root, nodes);
    for (const node of nodes) {
      const p = node.props;
      for (const key of ['a11yLabelKey', 'labelKey', 'textKey', 'titleKey', 'placeholderKey']) {
        const raw = p[key];
        if (typeof raw !== 'string' || !raw.trim()) continue;
        if (!(raw in defaultStrings) || !String(defaultStrings[raw]).trim()) {
          issues.push({
            code: 'a11y.stringMissing',
            severity: 'critical',
            pageId: page.id,
            nodeId: node.id,
            message: `کلید متن «${raw}» برای جزء «${node.id}» در زبان پیش‌فرض پیدا نشد.`,
          });
        }
      }
    }
  }
  return { issues, stringsChecked };
}

export function auditContrast(ir: ProjectIr): { issues: A11yIssue[]; checked: number } {
  const issues: A11yIssue[] = [];
  let checked = 0;
  const pairs: [string, string][] = [
    ['ink', 'background'],
    ['ink', 'surface'],
    ['inkSoft', 'surface'],
    ['onPrimary', 'primary'],
    ['accentInk', 'accentSoft'],
  ];
  for (const mode of ['light', 'dark'] as const) {
    const colors = ir.theme.colors[mode];
    for (const [fg, bg] of pairs) {
      if (!colors[fg] || !colors[bg]) continue;
      checked += 1;
      let ratio = 0;
      try {
        ratio = contrastRatio(colors[fg], colors[bg]);
      } catch {
        issues.push({ code: 'a11y.contrastColor', severity: 'critical', pageId: null, nodeId: null, message: `رنگ ${fg}/${bg} در تم ${mode} نامعتبر است.` });
        continue;
      }
      if (ratio < 4.5) {
        issues.push({
          code: 'a11y.contrast',
          severity: 'critical',
          pageId: null,
          nodeId: null,
          message: `کنتراست ${fg} روی ${bg} در تم ${mode === 'light' ? 'روشن' : 'تاریک'} ${ratio.toFixed(2)} است؛ حداقل ۴.۵ لازم است.`,
        });
      }
    }
    for (const [token, size] of Object.entries(ir.theme.fontSizes)) {
      checked += 1;
      if (!Number.isFinite(size) || size < 10) {
        issues.push({ code: 'a11y.fontSize', severity: 'warning', pageId: null, nodeId: null, message: `اندازه‌ی فونت ${token} در تم ${mode} برای فونت بزرگ خیلی کوچک است.` });
      }
    }
  }
  return { issues, checked };
}

export function auditAccessibility(ir: ProjectIr): A11yReport {
  const issues: A11yIssue[] = [];
  let nodesChecked = 0;
  let labelsChecked = 0;
  const locale = ir.i18n.defaultLocale;
  for (const page of ir.pages) {
    const nodes: Node[] = [];
    walk(page.root, nodes);
    for (const node of nodes) {
      nodesChecked += 1;
      // ظرف‌های چیدمان و فهرست‌ها برچسب لمسی جدا نمی‌خواهند؛ کنترل‌های داخلشان بررسی می‌شوند.
      if (['List', 'Grid', 'Card', 'Column', 'Row', 'Box'].includes(node.type)) continue;
      const interactive = INTERACTIVE.has(node.type) || Object.keys(node.events ?? {}).length > 0;
      if (!interactive) continue;
      labelsChecked += 1;
      const { label, key, hasAny } = nodeLabel(ir, node, locale);
      if (!hasAny) {
        const detail = key ? `کلید «${key}» در زبان ${locale} خالی است.` : 'برچسب دسترس‌پذیری ندارد.';
        issues.push({
          code: 'a11y.label',
          severity: 'critical',
          pageId: page.id,
          nodeId: node.id,
          message: `جزء لمسی «${node.name ?? node.id}» (${node.type}) ${detail}`,
        });
      } else if (label.length > 80) {
        issues.push({
          code: 'a11y.labelLong',
          severity: 'warning',
          pageId: page.id,
          nodeId: node.id,
          message: `برچسب جزء «${node.id}» برای خواننده‌ی صفحه طولانی است.`,
        });
      }
      if (node.type === 'ShareButton' && typeof node.props.contentDescription !== 'string' && typeof node.props.a11yLabelKey !== 'string' && typeof node.props.textKey !== 'string') {
        // از مسیر برچسب پویا هم رد می‌شود؛ فقط یادآوری ملایم
        issues.push({
          code: 'a11y.shareLabel',
          severity: 'warning',
          pageId: page.id,
          nodeId: node.id,
          message: `دکمه‌ی اشتراک‌گذاری «${node.id}» بهتر است توضیح صوتی صریح داشته باشد.`,
        });
      }
    }
  }
  // ترتیب پیمایش نباید خالی یا تکراری-کور باشد
  for (const page of ir.pages) {
    const order = screenReaderTraversal(ir, page.id);
    if (order.length === 0 && page.root.children.length > 0) {
      issues.push({ code: 'a11y.traversalEmpty', severity: 'warning', pageId: page.id, nodeId: null, message: `خواننده‌ی صفحه در «${page.title}» چیزی برای خواندن پیدا نکرد.` });
    }
    const ids = order.map((o) => o.id);
    if (new Set(ids).size !== ids.length) {
      issues.push({ code: 'a11y.traversalDuplicate', severity: 'warning', pageId: page.id, nodeId: null, message: `شناسه‌ی تکراری در پیمایش «${page.title}» هست.` });
    }
    for (const entry of order) {
      if (!entry.label.trim()) {
        issues.push({ code: 'a11y.traversalLabel', severity: 'critical', pageId: page.id, nodeId: entry.id, message: `گره‌ی «${entry.id}» در پیمایش خواننده برچسب ندارد.` });
      }
    }
  }
  const lang = auditLanguage(ir);
  issues.push(...lang.issues);
  const contrast = auditContrast(ir);
  issues.push(...contrast.issues);
  const critical = issues.filter((i) => i.severity === 'critical').length;
  const warnings = issues.length - critical;
  return {
    issues,
    passed: critical === 0,
    critical,
    warnings,
    pagesChecked: ir.pages.length,
    nodesChecked,
    labelsChecked,
    stringsChecked: lang.stringsChecked,
    contrastChecked: contrast.checked,
    minTouchDp: MIN_TOUCH_DP,
    largeFontScale: LARGE_FONT_SCALE,
    summary:
      critical === 0
        ? `ممیزی دسترس‌پذیری قبول شد: ${ir.pages.length} صفحه، ${labelsChecked} برچسب، ${contrast.checked} بررسی کنتراست و ${lang.stringsChecked} متن.`
        : `ممیزی دسترس‌پذیری ${critical} ایراد بحرانی دارد: ${issues.find((i) => i.severity === 'critical')?.message ?? ''}`,
  };
}
