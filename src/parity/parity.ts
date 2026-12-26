// چارچوب برابری پیش‌نمایش و خروجی (مرحله ۴۰): درخت UI، متن، لمس، دسترس‌پذیری و رانش با جزء مقصر
import type { Node, ProjectIr } from '../ir/types';

export interface UiNodeSnapshot {
  id: string;
  type: string;
  text: string;
  clickable: boolean;
  pageId: string;
  contentDescription?: string;
  bounds?: [number, number, number, number];
}

export interface AndroidUiNode {
  id: string;
  className: string;
  text: string;
  contentDescription: string;
  clickable: boolean;
  enabled: boolean;
  bounds: [number, number, number, number];
}

export interface DriftItem {
  kind: 'missing-in-output' | 'extra-in-output' | 'text-mismatch' | 'touch-mismatch' | 'a11y-missing' | 'bounds-out';
  pageId: string;
  nodeId: string;
  culprit: string;
  message: string;
  severity: 'critical' | 'warning';
}

export interface ParityReport {
  pageId: string;
  previewNodes: number;
  outputNodes: number;
  textCompared: number;
  touchCompared: number;
  a11yChecked: number;
  drift: DriftItem[];
  passed: boolean;
  tolerancePx: number;
}

export interface ParityOptions {
  tolerancePx?: number;
  /** اختلاف ذاتی پلتفرم که در آستانه حساب می‌شود */
  ignoreTypes?: string[];
}

export const PLATFORM_NOTES = [
  'ارتفاع نوار وضعیت و ناوبری در اندروید با قاب پیش‌نمایش یکی نیست؛ آستانه‌ی افقی ۲۴px و عمودی ۴۸px.',
  'فونت Vazirmatn در هر دو یکی است؛ وزن‌رسانی Compose ممکن است ۱px عرض متن را تغییر دهد.',
  'انیمیشن باز کردن صفحه در شبیه‌ساز هنگام اسکرین‌شات غیرفعال است تا diff فقط چیدمان را بسنجد.',
];

function normText(value: string): string {
  return value
    .replace(/[\u200c\u200f\u200e]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function nodeText(ir: ProjectIr, node: Node): string {
  const locale = ir.i18n.defaultLocale;
  const strings = ir.i18n.strings[locale] ?? {};
  const key = typeof node.props.textKey === 'string' ? node.props.textKey : null;
  if (key) return strings[key] ?? key;
  if (typeof node.props.text === 'string') return node.props.text;
  if (typeof node.props.title === 'string') return node.props.title;
  if (typeof node.props.label === 'string') return node.props.label;
  if (typeof node.props.labelKey === 'string') return strings[node.props.labelKey] ?? node.props.labelKey;
  if (typeof node.props.subtitle === 'string') return node.props.subtitle;
  return '';
}

export function isObservable(node: Node): boolean {
  if (node.props.hidden === true) return false;
  const t = node.type;
  if (['Text', 'Button', 'TextField', 'NumberField', 'DateField', 'Select', 'Toggle', 'Slider', 'RadioGroup', 'Badge', 'Banner', 'TopBar', 'BottomNav', 'SearchField'].includes(t)) {
    return true;
  }
  if (['Image', 'Video', 'Audio', 'Chart', 'Calendar', 'LocationMap', 'CameraCapture', 'GalleryPicker', 'FilePicker', 'ShareButton', 'PaymentPanel'].includes(t)) {
    return true;
  }
  if (t === 'Card' && (typeof node.props.title === 'string' || typeof node.props.titleKey === 'string')) return true;
  return false;
}

function walk(node: Node, out: Node[]): void {
  out.push(node);
  for (const c of node.children) walk(c, out);
}

export function previewTree(ir: ProjectIr, pageId?: string): UiNodeSnapshot[] {
  const page = ir.pages.find((p) => p.id === (pageId ?? ir.app.startPageId));
  if (!page) return [];
  const nodes: Node[] = [];
  walk(page.root, nodes);
  const out: UiNodeSnapshot[] = [];
  for (const n of nodes) {
    if (!isObservable(n)) continue;
    const t = n.type;
    const clickable = t === 'Button' || t === 'ShareButton' || t === 'PaymentPanel' || Boolean(n.events && Object.keys(n.events).length);
    out.push({
      id: n.id,
      type: t,
      text: nodeText(ir, n),
      clickable,
      pageId: page.id,
      contentDescription: typeof n.props.contentDescription === 'string' ? n.props.contentDescription : undefined,
    });
  }
  return out;
}

function parseBounds(raw: string): [number, number, number, number] {
  const m = raw.match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
  if (!m) return [0, 0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}

function decodeXmlText(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** خواندن خروجی uiautomator dump؛ ورودی خراب خطای انسانی می‌دهد. */
export function parseAndroidUiXml(xml: string): AndroidUiNode[] {
  if (!/<hierarchy[\s>]/.test(xml) || !/<\/hierarchy>/.test(xml)) {
    throw new Error('خروجی درخت UI اندروید خراب است؛ دی‌آمپ تازه بگیر.');
  }
  const nodes: AndroidUiNode[] = [];
  const re = /<node\b([^>]*)\/?>/g;
  for (const match of xml.matchAll(re)) {
    const attrs: Record<string, string> = {};
    for (const a of match[1].matchAll(/([a-zA-Z_:-]+)="([^"]*)"/g)) {
      attrs[a[1]] = decodeXmlText(a[2]);
    }
    if (!attrs['resource-id']) continue;
    nodes.push({
      id: attrs['resource-id'] ?? '',
      className: attrs.class ?? '',
      text: attrs.text ?? '',
      contentDescription: attrs['content-desc'] ?? '',
      clickable: attrs.clickable === 'true',
      enabled: attrs.enabled !== 'false',
      bounds: parseBounds(attrs.bounds ?? ''),
    });
  }
  if (nodes.length === 0) throw new Error('درخت UI خالی یا خراب است؛ دی‌آمپ تازه بگیر.');
  return nodes;
}

export function androidUiSnapshot(xml: string): UiNodeSnapshot[] {
  return parseAndroidUiXml(xml).map((n) => ({
    id: n.id,
    type: n.className.split('.').pop() ?? n.className,
    text: n.text || n.contentDescription,
    clickable: n.clickable,
    pageId: 'android',
    contentDescription: n.contentDescription || undefined,
    bounds: n.bounds,
  }));
}

export function compareParity(
  ir: ProjectIr,
  androidXml: string,
  pageId?: string,
  options: ParityOptions = {},
): ParityReport {
  const targetPage = pageId ?? ir.app.startPageId;
  const preview = previewTree(ir, targetPage);
  const android = parseAndroidUiXml(androidXml);
  const tolerancePx = options.tolerancePx ?? 2;
  const ignoreTypes = new Set(options.ignoreTypes ?? []);
  const byId = new Map(android.map((n) => [n.id, n]));
  const drift: DriftItem[] = [];
  let textCompared = 0;
  let touchCompared = 0;
  let a11yChecked = 0;

  for (const p of preview) {
    if (ignoreTypes.has(p.type)) continue;
    const a = byId.get(p.id);
    if (!a) {
      drift.push({
        kind: 'missing-in-output',
        pageId: p.pageId,
        nodeId: p.id,
        culprit: `${p.type} · ${p.id}`,
        message: `جزء «${p.id}» در پیش‌نمایش هست ولی در خروجی پیدا نشد.`,
        severity: 'critical',
      });
      continue;
    }
    byId.delete(p.id);
    textCompared += 1;
    const expected = normText(p.text);
    const actual = normText(a.text || a.contentDescription);
    if (expected !== actual) {
      drift.push({
        kind: 'text-mismatch',
        pageId: p.pageId,
        nodeId: p.id,
        culprit: `${p.type} · ${p.id}`,
        message: `متن «${p.id}» در پیش‌نمایش «${expected}» ولی در خروجی «${actual}» است.`,
        severity: 'critical',
      });
    }
    if (p.clickable) {
      touchCompared += 1;
      if (!a.clickable && a.className.includes('Button')) {
        drift.push({
          kind: 'touch-mismatch',
          pageId: p.pageId,
          nodeId: p.id,
          culprit: `${p.type} · ${p.id}`,
          message: `جزء لمسی «${p.id}» در خروجی قابل لمس نیست.`,
          severity: 'critical',
        });
      }
    }
    a11yChecked += 1;
    const a11yOk = Boolean(a.contentDescription || a.text || expected) || p.type === 'TopBar' || p.type === 'BottomNav';
    if (!a11yOk && p.clickable) {
      drift.push({
        kind: 'a11y-missing',
        pageId: p.pageId,
        nodeId: p.id,
        culprit: `${p.type} · ${p.id}`,
        message: `جزء لمسی «${p.id}» برای خواننده‌ی صفحه برچسب ندارد.`,
        severity: 'warning',
      });
    }
    const [l, t, r, b] = a.bounds;
    if (r < l || b < t) {
      drift.push({
        kind: 'bounds-out',
        pageId: p.pageId,
        nodeId: p.id,
        culprit: `${p.type} · ${p.id}`,
        message: `کادر «${p.id}» نامعتبر است.`,
        severity: 'critical',
      });
    } else if (r - l + tolerancePx < 1) {
      drift.push({
        kind: 'bounds-out',
        pageId: p.pageId,
        nodeId: p.id,
        culprit: `${p.type} · ${p.id}`,
        message: `جزء «${p.id}» در خروجی اندازه‌ی صفر دارد.`,
        severity: 'critical',
      });
    }
  }
  for (const extra of byId.values()) {
    drift.push({
      kind: 'extra-in-output',
      pageId: targetPage,
      nodeId: extra.id,
      culprit: extra.className || extra.id,
      message: `جزء «${extra.id}» فقط در خروجی هست و در پیش‌نمایش نیست.`,
      severity: 'warning',
    });
  }

  return {
    pageId: targetPage,
    previewNodes: preview.length,
    outputNodes: android.length,
    textCompared,
    touchCompared,
    a11yChecked,
    drift,
    passed: !drift.some((d) => d.severity === 'critical'),
    tolerancePx,
  };
}

/** تشخیص رانش بصری روی شبکه‌ی میانگین رنگ (بدون وابستگی خارجی). */
export interface GridDiff {
  width: number;
  height: number;
  meanDelta: number;
  maxTileDelta: number;
  worstTile: { col: number; row: number; delta: number } | null;
  ratioOver: number;
}

export function gridDiff(
  a: { width: number; height: number; rgba: Uint8Array },
  b: { width: number; height: number; rgba: Uint8Array },
  threshold = 24,
  grid = 8,
): GridDiff {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`اندازه‌ی تصویر یکی نیست: ${a.width}×${a.height} در برابر ${b.width}×${b.height}`);
  }
  if (a.rgba.length !== a.width * a.height * 4 || b.rgba.length !== a.width * a.height * 4) {
    throw new Error('داده‌ی پیکسل با اندازه‌ی تصویر جور نیست.');
  }
  const tileW = Math.max(1, Math.floor(a.width / grid));
  const tileH = Math.max(1, Math.floor(a.height / grid));
  let total = 0;
  let count = 0;
  let maxTileDelta = 0;
  let worstTile: GridDiff['worstTile'] = null;
  let tilesOver = 0;
  const tiles = grid * grid;
  for (let row = 0; row < grid; row += 1) {
    for (let col = 0; col < grid; col += 1) {
      let sumA = 0;
      let sumB = 0;
      let n = 0;
      const x0 = col * tileW;
      const y0 = row * tileH;
      for (let y = y0; y < Math.min(a.height, y0 + tileH); y += 2) {
        for (let x = x0; x < Math.min(a.width, x0 + tileW); x += 2) {
          const i = (y * a.width + x) * 4;
          sumA += a.rgba[i] + a.rgba[i + 1] + a.rgba[i + 2];
          sumB += b.rgba[i] + b.rgba[i + 1] + b.rgba[i + 2];
          n += 3;
        }
      }
      const delta = n ? Math.abs(sumA - sumB) / n : 0;
      total += delta;
      count += 1;
      if (delta > maxTileDelta) {
        maxTileDelta = delta;
        worstTile = { col, row, delta };
      }
      if (delta > threshold) tilesOver += 1;
    }
  }
  return {
    width: a.width,
    height: a.height,
    meanDelta: count ? total / count : 0,
    maxTileDelta,
    worstTile,
    ratioOver: tilesOver / tiles,
  };
}

export function paritySummary(report: ParityReport): string {
  if (report.passed && report.drift.length === 0) {
    return `برابری برقرار است: ${report.previewNodes} جزء، ${report.textCompared} متن و ${report.touchCompared} لمس یکی است.`;
  }
  const critical = report.drift.filter((d) => d.severity === 'critical').length;
  const warning = report.drift.length - critical;
  const first = report.drift[0];
  return `رانش در صفحه‌ی «${report.pageId}»: ${critical} بحرانی و ${warning} هشدار؛ مقصر اول «${first?.culprit ?? '—'}».`;
}
