import type { Command, Json, Node, Page, ProjectIr } from '../ir/types';
import { makeCapability } from '../native/capabilities';

export type PaletteKind =
  | 'Text' | 'Button' | 'Card' | 'Banner' | 'Image' | 'Spacer' | 'Divider'
  | 'Section' | 'Stack' | 'Skeleton' | 'EmptyState' | 'ErrorState'
  | 'NumberField' | 'DateField' | 'Toggle' | 'Slider' | 'RadioGroup' | 'FileField'
  | 'Video' | 'Audio' | 'Chart' | 'Calendar'
  | 'CameraCapture' | 'GalleryPicker' | 'FilePicker' | 'ShareButton'
  | 'LocationMap' | 'SensorMonitor' | 'NotificationPanel' | 'PaymentPanel';

export interface PaletteItem {
  kind: PaletteKind;
  label: string;
  icon: string;
}

export const PALETTE_ITEMS: PaletteItem[] = [
  { kind: 'Text', label: 'متن', icon: 'text' },
  { kind: 'Button', label: 'دکمه', icon: 'button' },
  { kind: 'Card', label: 'کارت', icon: 'card' },
  { kind: 'Banner', label: 'اعلان', icon: 'sparkles' },
  { kind: 'Image', label: 'تصویر', icon: 'image' },
  { kind: 'Spacer', label: 'فاصله', icon: 'safeArea' },
  { kind: 'Divider', label: 'خط', icon: 'minus' },
];

export const KIND_LABELS: Record<string, string> = {
  Column: 'ستون',
  Row: 'ردیف',
  Box: 'جعبه',
  Card: 'کارت',
  Text: 'متن',
  Button: 'دکمه',
  TextField: 'ورودی متن',
  Select: 'انتخاب‌گر',
  Image: 'تصویر',
  List: 'فهرست',
  Grid: 'گرید',
  Badge: 'نشان',
  Divider: 'جداکننده',
  Spacer: 'فاصله',
  TopBar: 'نوار بالا',
  BottomNav: 'ناوبری پایین',
  Form: 'فرم',
  Banner: 'اعلان',
  Cart: 'سبد خرید',
  Section: 'بخش',
  Stack: 'روی‌هم',
  Skeleton: 'جای‌نگهدار',
  EmptyState: 'حالت خالی',
  ErrorState: 'حالت خطا',
  NumberField: 'ورودی عدد',
  DateField: 'تاریخ',
  Toggle: 'کلید روشن/خاموش',
  Slider: 'اسلایدر',
  RadioGroup: 'گروه رادیویی',
  FileField: 'انتخاب فایل',
  Video: 'ویدیو',
  Audio: 'صدا',
  Chart: 'نمودار',
  Calendar: 'تقویم',
  CameraCapture: 'گرفتن عکس',
  GalleryPicker: 'انتخاب از گالری',
  FilePicker: 'انتخاب فایل',
  ShareButton: 'اشتراک‌گذاری',
  LocationMap: 'نقشه و موقعیت',
  SensorMonitor: 'حسگرها',
  NotificationPanel: 'اعلان و یادآوری',
  PaymentPanel: 'پرداخت داخل اپ',
};

export const CONTAINER_KINDS = ['Column', 'Row', 'Box', 'Card', 'Form', 'List', 'Grid', 'Section', 'Stack'];

export function allNodes(ir: ProjectIr): Map<string, Node> {
  const map = new Map<string, Node>();
  const walk = (n: Node) => {
    map.set(n.id, n);
    n.children.forEach(walk);
  };
  ir.pages.forEach((p) => walk(p.root));
  return map;
}

export function findNode(root: Node, id: string): Node | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

export function findParent(root: Node, id: string): Node | null {
  for (const c of root.children) {
    if (c.id === id) return root;
    const f = findParent(c, id);
    if (f) return f;
  }
  return null;
}

export function isContainerKind(kind: string): boolean {
  return CONTAINER_KINDS.includes(kind);
}

export function findPageOfNode(ir: ProjectIr, nodeId: string): Page | null {
  for (const p of ir.pages) {
    if (findNode(p.root, nodeId)) return p;
  }
  return null;
}

export function defaultDropContainer(page: Page): string {
  const findScrollable = (n: Node): string | null => {
    if (n.type === 'Column' && n.props.scroll === true) return n.id;
    for (const c of n.children) {
      const found = findScrollable(c);
      if (found) return found;
    }
    return null;
  };
  return findScrollable(page.root) ?? page.root.id;
}

function nextNodeId(ir: ProjectIr, kind: PaletteKind): string {
  const ids = setOfNodeIds(ir);
  const base = `cmp_${kind.toLowerCase()}`;
  let n = 1;
  while (ids.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

function setOfNodeIds(ir: ProjectIr): Set<string> {
  return new Set(allNodes(ir).keys());
}

function nextTextKey(ir: ProjectIr, base: string): string {
  const map = ir.i18n.strings[ir.i18n.defaultLocale] ?? {};
  let n = 1;
  while (Object.prototype.hasOwnProperty.call(map, `${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

export function planAddComponent(
  ir: ProjectIr,
  kind: PaletteKind,
  pageId: string,
  parentId: string,
  index?: number | null,
): { commands: Command[]; nodeId: string; title: string } | { error: string } {
  const page = ir.pages.find((p) => p.id === pageId);
  if (!page) return { error: 'صفحه‌ی مقصد پیدا نشد' };
  const parent = findNode(page.root, parentId);
  if (!parent) return { error: 'ظرف مقصد پیدا نشد' };
  if (!isContainerKind(parent.type)) return { error: 'فقط داخل ستون، ردیف، جعبه، کارت یا فرم می‌شود جزء گذاشت' };
  if (['List', 'Grid'].includes(parent.type) && parent.children.length > 0) {
    return { error: 'فهرست و گرید فقط یک قالب ردیف می‌پذیرند' };
  }

  const nodeId = nextNodeId(ir, kind);
  const commands: Command[] = [];
  let node: Node;
  const label = PALETTE_ITEMS.find((i) => i.kind === kind)?.label ?? 'جزء';

  switch (kind) {
    case 'Text': {
      const key = nextTextKey(ir, 'new_text');
      const props: Record<string, Json> = {
        textKey: key,
        fontSize: 'md',
        weight: 'regular',
        color: 'ink',
      };
      commands.push({ type: 'textSet', key, value: 'متن تازه' });
      node = { id: nodeId, type: 'Text', name: 'متن تازه', props, children: [], events: {} };
      break;
    }
    case 'Button': {
      const key = nextTextKey(ir, 'new_button');
      commands.push({ type: 'textSet', key, value: 'دکمه‌ی تازه' });
      node = {
        id: nodeId,
        type: 'Button',
        name: 'دکمه‌ی تازه',
        props: { labelKey: key, style: 'primary' },
        children: [],
        events: {},
      };
      break;
    }
    case 'Card': {
      const key = nextTextKey(ir, 'new_card');
      commands.push({ type: 'textSet', key, value: 'کارت تازه' });
      node = {
        id: nodeId,
        type: 'Card',
        name: 'کارت تازه',
        props: { padding: 'md', gap: 'sm' },
        children: [
          {
            id: `${nodeId}_title`,
            type: 'Text',
            name: 'عنوان کارت',
            props: { textKey: key, fontSize: 'md', weight: 'semibold', color: 'ink' },
            children: [],
            events: {},
          },
        ],
        events: {},
      };
      break;
    }
    case 'Banner': {
      const key = nextTextKey(ir, 'new_banner');
      commands.push({ type: 'textSet', key, value: 'پیام تازه' });
      node = {
        id: nodeId,
        type: 'Banner',
        name: 'اعلان تازه',
        props: { textKey: key, tone: 'info' },
        children: [],
        events: {},
      };
      break;
    }
    case 'Image': {
      const asset = ir.assets.find((a) => a.kind === 'image');
      if (!asset) return { error: 'اول یک تصویر به پروژه اضافه کن' };
      const key = nextTextKey(ir, 'new_image_alt');
      commands.push({ type: 'textSet', key, value: 'تصویر تازه' });
      node = {
        id: nodeId,
        type: 'Image',
        name: 'تصویر تازه',
        props: { assetId: asset.id, altKey: key, aspect: 1, radius: 'md' },
        children: [],
        events: {},
      };
      break;
    }
    case 'Spacer':
      node = { id: nodeId, type: 'Spacer', name: 'فاصله', props: { size: 'md' }, children: [], events: {} };
      break;
    case 'Divider':
      node = {
        id: nodeId,
        type: 'Divider',
        name: 'جداکننده',
        props: { color: 'outline', thickness: 1 },
        children: [],
        events: {},
      };
      break;
    case 'Section': {
      const key = nextTextKey(ir, 'new_section');
      commands.push({ type: 'textSet', key, value: 'بخش تازه' });
      node = {
        id: nodeId,
        type: 'Section',
        name: 'بخش تازه',
        props: { titleKey: key, gap: 'md' },
        children: [],
        events: {},
      };
      break;
    }
    case 'Stack':
      node = { id: nodeId, type: 'Stack', name: 'روی‌هم', props: {}, children: [], events: {} };
      break;
    case 'Skeleton':
      node = { id: nodeId, type: 'Skeleton', name: 'جای‌نگهدار', props: { height: 16, radius: 'md' }, children: [], events: {} };
      break;
    case 'EmptyState': {
      const key = nextTextKey(ir, 'new_empty');
      commands.push({ type: 'textSet', key, value: 'هنوز چیزی اینجا نیست' });
      node = {
        id: nodeId,
        type: 'EmptyState',
        name: 'حالت خالی',
        props: { textKey: key, icon: 'shop' },
        children: [],
        events: {},
      };
      break;
    }
    case 'ErrorState': {
      const key = nextTextKey(ir, 'new_error');
      commands.push({ type: 'textSet', key, value: 'مشکلی پیش آمد' });
      node = {
        id: nodeId,
        type: 'ErrorState',
        name: 'حالت خطا',
        props: { textKey: key, icon: 'close' },
        children: [],
        events: {},
      };
      break;
    }
    case 'NumberField':
    case 'DateField':
    case 'Toggle':
    case 'Slider':
    case 'RadioGroup':
    case 'FileField': {
      const base = kind.toLowerCase();
      let stateName = `field_${base}`;
      const taken = new Set<string>([
        ...Object.keys(ir.i18n.strings[ir.i18n.defaultLocale] ?? {}).map(() => ''),
        ...ir.logic.appState.map((st) => st.name),
        ...ir.pages.flatMap((p) => p.state.map((st) => st.name)),
      ]);
      let n = 1;
      while (taken.has(`${stateName}_${n}`)) n += 1;
      stateName = `${stateName}_${n}`;
      const kindOf = kind === 'Toggle' ? 'bool' : kind === 'NumberField' || kind === 'Slider' ? 'number' : 'string';
      const initial: Json = kind === 'Toggle' ? false : kind === 'NumberField' || kind === 'Slider' ? (kind === 'Slider' ? 20 : 0) : '';
      commands.push({
        type: 'stateVarSet',
        scope: 'page',
        pageId,
        stateVar: { id: `st_${stateName}`, name: stateName, kind: kindOf, initial },
      });
      const labelKey = nextTextKey(ir, `new_${base}_label`);
      const labels: Record<string, string> = {
        NumberField: 'مبلغ (تومان)',
        DateField: 'تاریخ',
        Toggle: 'فعال باشد',
        Slider: 'مقدار',
        RadioGroup: 'انتخاب کن',
        FileField: 'فایل',
      };
      commands.push({ type: 'textSet', key: labelKey, value: labels[kind] });
      const props: Record<string, Json> = { labelKey, stateKey: stateName };
      if (kind === 'NumberField') {
        props.unit = 'تومان';
        props.min = 0;
      } else if (kind === 'DateField') {
        props.calendar = 'jalali';
      } else if (kind === 'Slider') {
        props.min = 0;
        props.max = 100;
        props.step = 1;
        props.format = 'number';
      } else if (kind === 'RadioGroup') {
        const o1 = nextTextKey(ir, 'new_radio_a');
        const o2 = nextTextKey(ir, 'new_radio_b');
        commands.push({ type: 'textSet', key: o1, value: 'گزینه‌ی اول' });
        commands.push({ type: 'textSet', key: o2, value: 'گزینه‌ی دوم' });
        props.options = [
          { value: 'a', labelKey: o1 },
          { value: 'b', labelKey: o2 },
        ];
      } else if (kind === 'FileField') {
        props.maxSizeMb = 5;
      }
      node = { id: nodeId, type: kind, name: labels[kind], props, children: [], events: {} };
      break;
    }
    case 'Video':
    case 'Audio': {
      const key = nextTextKey(ir, `new_${kind.toLowerCase()}_title`);
      commands.push({ type: 'textSet', key, value: kind === 'Video' ? 'ویدیوی معرفی' : 'پیام صوتی' });
      node = {
        id: nodeId,
        type: kind,
        name: kind === 'Video' ? 'ویدیو' : 'صدا',
        props: { titleKey: key, duration: kind === 'Video' ? '۰:۴۵' : '۲:۱۰', controls: true },
        children: [],
        events: {},
      };
      break;
    }
    case 'Chart': {
      const key = nextTextKey(ir, 'new_chart_title');
      commands.push({ type: 'textSet', key, value: 'نمودار فروش هفته' });
      node = {
        id: nodeId,
        type: 'Chart',
        name: 'نمودار',
        props: { titleKey: key, chartType: 'bar', values: [4, 8, 6, 10, 7] },
        children: [],
        events: {},
      };
      break;
    }
    case 'Calendar': {
      const key = nextTextKey(ir, 'new_calendar_title');
      commands.push({ type: 'textSet', key, value: 'تقویم شمسی' });
      node = {
        id: nodeId,
        type: 'Calendar',
        name: 'تقویم',
        props: { titleKey: key, calendar: 'jalali', year: 1404, month: 9 },
        children: [],
        events: {},
      };
      break;
    }
    case 'CameraCapture':
    case 'GalleryPicker':
    case 'FilePicker':
    case 'ShareButton': {
      const base = kind.toLowerCase();
      const labels: Record<string, string> = { CameraCapture: 'گرفتن عکس', GalleryPicker: 'انتخاب از گالری', FilePicker: 'انتخاب فایل', ShareButton: 'اشتراک‌گذاری' };
      const key = nextTextKey(ir, `new_${base}_label`);
      commands.push({ type: 'textSet', key, value: labels[kind] });
      const needKind = kind === 'CameraCapture' ? 'camera' : kind === 'GalleryPicker' ? 'gallery' : kind === 'FilePicker' ? 'file' : 'share';
      if (!ir.native.capabilities.some((c) => c.enabled && c.kind === needKind)) {
        commands.push({ type: 'nativeCapabilitySet', capability: makeCapability(needKind) });
      }
      const taken = new Set([...ir.logic.appState, ...ir.pages.flatMap((p) => p.state)].map((st) => st.name));
      let stateName = ''; let n = 1;
      if (kind !== 'ShareButton') {
        do { stateName = `media_${base}_${n}`; n += 1; } while (taken.has(stateName));
        commands.push({ type: 'stateVarSet', scope: 'page', pageId, stateVar: { id: `st_${stateName}`, name: stateName, kind: 'string', initial: '' } });
      }
      node = {
        id: nodeId,
        type: kind,
        name: labels[kind],
        props: { labelKey: key, ...(stateName ? { stateKey: stateName } : {}) },
        children: [],
        events: {},
      };
      break;
    }
    case 'LocationMap':
    case 'SensorMonitor': {
      const key = nextTextKey(ir, `new_${kind.toLowerCase()}_title`);
      const labels: Record<string, string> = { LocationMap: 'موقعیت فروشگاه', SensorMonitor: 'وضعیت حسگرها' };
      commands.push({ type: 'textSet', key, value: labels[kind] });
      const needKind = kind === 'LocationMap' ? 'location' : 'sensor';
      if (!ir.native.capabilities.some((c) => c.enabled && c.kind === needKind)) {
        commands.push({ type: 'nativeCapabilitySet', capability: makeCapability(needKind) });
      }
      node = { id: nodeId, type: kind, name: labels[kind], props: { titleKey: key }, children: [], events: {} };
      break;
    }
    case 'NotificationPanel': {
      const key = nextTextKey(ir, 'new_notif_title');
      commands.push({ type: 'textSet', key, value: 'یادآوری سفارش' });
      if (!ir.native.capabilities.some((c) => c.enabled && c.kind === 'notifications')) {
        commands.push({ type: 'nativeCapabilitySet', capability: makeCapability('notifications') });
      }
      node = { id: nodeId, type: 'NotificationPanel', name: 'اعلان و یادآوری', props: { titleKey: key }, children: [], events: {} };
      break;
    }
    case 'PaymentPanel': {
      const key = nextTextKey(ir, 'new_payment_title');
      commands.push({ type: 'textSet', key, value: 'پرداخت سفارش' });
      if (!ir.native.capabilities.some((c) => c.enabled && c.kind === 'payment')) {
        commands.push({ type: 'nativeCapabilitySet', capability: makeCapability('payment') });
      }
      node = { id: nodeId, type: 'PaymentPanel', name: 'پرداخت داخل اپ', props: { titleKey: key, gatewayName: 'درگاه امن' }, children: [], events: {} };
      break;
    }
  }

  commands.push({
    type: 'componentAdd',
    pageId,
    parentId,
    index: index ?? parent.children.length,
    node,
  });
  return { commands, nodeId, title: `افزودن ${label} به «${parent.name ?? KIND_LABELS[parent.type] ?? parent.type}»` };
}

export function cloneSuffixCandidates(nodeId: string): string[] {
  return [`${nodeId}_copy`, `${nodeId}_copy2`, `${nodeId}_copy3`, `${nodeId}_copy4`];
}

export function nextCloneId(ir: ProjectIr, nodeId: string): string {
  const ids = setOfNodeIds(ir);
  for (const c of cloneSuffixCandidates(nodeId)) {
    if (!ids.has(c)) return c;
  }
  let n = 5;
  while (ids.has(`${nodeId}_copy${n}`)) n += 1;
  return `${nodeId}_copy${n}`;
}
