import type { Json, Node, Page, ProjectIr } from './types';
import { customCapability, validateCustomComponent, validateCustomFile } from '../custom/custom';
import { pluginManifest, validatePluginInstance } from '../plugins/catalog';

export interface ValidationIssue {
  code: string;
  message: string;
  path: string;
  nodeId?: string;
  pageId?: string;
}

export const COLOR_TOKENS = [
  'background',
  'surface',
  'surfaceVariant',
  'primary',
  'onPrimary',
  'primarySoft',
  'ink',
  'inkSoft',
  'outline',
  'accent',
  'accentSoft',
  'accentInk',
  'danger',
  'dangerSoft',
  'success',
  'successSoft',
];

export const SPACING_TOKENS = ['none', 'xs', 'sm', 'md', 'lg', 'xl'];
export const RADIUS_TOKENS = ['none', 'sm', 'md', 'lg', 'xl', 'full'];
export const FONT_SIZE_TOKENS = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'];
export const FONT_WEIGHT_TOKENS = ['regular', 'medium', 'semibold', 'bold'];
export const NODE_KINDS = [
  'Column',
  'Row',
  'Box',
  'Card',
  'Text',
  'Button',
  'TextField',
  'Select',
  'Image',
  'List',
  'Grid',
  'Badge',
  'Divider',
  'Spacer',
  'TopBar',
  'BottomNav',
  'Form',
  'Banner',
  'Cart',
  'Section',
  'Stack',
  'Skeleton',
  'EmptyState',
  'ErrorState',
  'NumberField',
  'DateField',
  'Toggle',
  'Slider',
  'RadioGroup',
  'FileField',
  'Video',
  'Audio',
  'Chart',
  'Calendar',
  'CameraCapture',
  'GalleryPicker',
  'FilePicker',
  'ShareButton',
  'LocationMap',
  'SensorMonitor',
  'NotificationPanel',
  'PaymentPanel',
];
export const ICONS = [
  'home',
  'shop',
  'cart',
  'receipt',
  'back',
  'plus',
  'minus',
  'trash',
  'check',
  'close',
  'search',
  'user',
  'phone',
  'location',
  'share',
  'star',
  'heart',
  'tag',
  'gift',
];

const REQUIRED_PERMISSIONS: Record<string, string[]> = {
  camera: ['android.permission.CAMERA'],
  gallery: ['android.permission.READ_MEDIA_IMAGES'],
  location: ['android.permission.ACCESS_FINE_LOCATION'],
  notifications: ['android.permission.POST_NOTIFICATIONS'],
  share: [],
  payment: [],
  file: [],
  sensor: [],
};

function hexToRgb(hex: string): [number, number, number] | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

export function contrast(hexA: string, hexB: string): number | null {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return null;
  const lum = (rgb: [number, number, number]) => {
    const ch = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function looksLikeSecret(s: string): boolean {
  const prefixed = (prefix: string, minLen: number) => {
    let idx = s.indexOf(prefix);
    while (idx >= 0) {
      const rest = s.slice(idx + prefix.length);
      let count = 0;
      for (const ch of rest.slice(0, minLen)) {
        if (/[A-Za-z0-9]/.test(ch)) count += 1;
      }
      if (count >= minLen) return true;
      idx = s.indexOf(prefix, idx + 1);
    }
    return false;
  };
  return (
    prefixed('sk-', 20) ||
    prefixed('ghp_', 20) ||
    prefixed('github_pat_', 20) ||
    prefixed('AKIA', 16) ||
    prefixed('AIza', 30) ||
    s.includes('PRIVATE KEY')
  );
}

function scanSecrets(value: unknown, path: string, out: ValidationIssue[]) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => scanSecrets(item, `${path}[${i}]`, out));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      const kp = path ? `${path}.${key}` : key;
      const lower = key.toLowerCase();
      const forbidden = ['apikey', 'api_key', 'secret', 'password', 'privatekey', 'keystore', 'token'].some(
        (p) => lower.includes(p),
      );
      if (forbidden && typeof v === 'string' && v.length > 0) {
        out.push({
          code: 'secret.forbiddenKey',
          message: `فیلد «${key}» نباید راز نگه دارد`,
          path: kp,
        });
      }
      scanSecrets(v, kp, out);
    }
    return;
  }
  if (typeof value === 'string' && looksLikeSecret(value)) {
    out.push({
      code: 'secret.pattern',
      message: 'متن شبیه کلید یا رمز در IR پیدا شد؛ راز فقط در کی‌چین سیستم‌عامل می‌ماند',
      path,
    });
  }
}

/** بررسی سریع وجود راز/کلید در هر مقدار JSON (برای وارد کردن بسته و گزارش‌ها). */
export function containsSecret(value: unknown): boolean {
  const out: ValidationIssue[] = [];
  scanSecrets(value, '', out);
  return out.length > 0;
}

function findNode(root: Node, id: string): Node | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const found = findNode(c, id);
    if (found) return found;
  }
  return null;
}

function valueMatchesKind(value: Json | undefined, kind: string): boolean {
  if (kind === 'string') return typeof value === 'string';
  if (kind === 'number') return typeof value === 'number';
  if (kind === 'bool') return typeof value === 'boolean';
  if (kind === 'list') return Array.isArray(value);
  if (kind === 'object') return !!value && typeof value === 'object' && !Array.isArray(value);
  return false;
}

function isContainer(kind: string): boolean {
  return ['Column', 'Row', 'Box', 'Card', 'Form', 'List', 'Grid', 'Section', 'Stack'].includes(kind);
}

function packageValid(id: string): boolean {
  const parts = id.split('.');
  return (
    parts.length >= 2 &&
    parts.every((part) => /^[A-Za-z][A-Za-z0-9_]*$/.test(part))
  );
}

export function validateIr(ir: ProjectIr): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (code: string, message: string, path: string) =>
    issues.push({ code, message, path });

  if (ir.schemaVersion !== 1) {
    add('schema.unsupported', 'نسخه‌ی اسکیمای IR پشتیبانی نمی‌شود', 'schemaVersion');
  }
  if (!ir.pages.length) add('app.noPages', 'برنامه دست‌کم به یک صفحه نیاز دارد', 'pages');

  // app
  if (!ir.app.nameFa.trim()) add('app.nameFa', 'نام فارسی برنامه خالی است', 'app.nameFa');
  if (!ir.app.nameEn.trim()) add('app.nameEn', 'نام لاتین برنامه خالی است', 'app.nameEn');
  if (!packageValid(ir.app.packageId)) {
    add('app.packageId', 'شناسه‌ی بسته‌ی اندروید معتبر نیست', 'app.packageId');
  }
  if (!ir.app.versionName.trim() || ir.app.versionName.includes(' ')) {
    add('app.versionName', 'نسخه‌ی برنامه باید بدون فاصله و غیرخالی باشد', 'app.versionName');
  }
  if (!ir.app.versionCode || ir.app.versionCode < 1) {
    add('app.versionCode', 'شماره‌ی ساخت باید دست‌کم ۱ باشد', 'app.versionCode');
  }
  const pageIds = new Set(ir.pages.map((p) => p.id));
  if (!pageIds.has(ir.app.startPageId)) {
    add('app.startPageBroken', 'صفحه‌ی شروع به صفحه‌ی موجود اشاره نمی‌کند', 'app.startPageId');
  }
  if (!pageIds.has(ir.navigation.startPageId) || ir.navigation.startPageId !== ir.app.startPageId) {
    add('nav.startMismatch', 'صفحه‌ی شروع ناوبری با صفحه‌ی شروع برنامه یکی نیست', 'navigation.startPageId');
  }

  // theme
  if (!['light', 'dark', 'system'].includes(ir.theme.mode)) {
    add('theme.mode', 'حالت تم باید light، dark یا system باشد', 'theme.mode');
  }
  for (const mode of ['light', 'dark'] as const) {
    const colors = ir.theme.colors[mode];
    for (const token of COLOR_TOKENS) {
      const value = colors[token];
      if (!value) {
        add('theme.colorMissing', `توکن رنگ «${token}» در تم ${mode} نیست`, `theme.colors.${mode}.${token}`);
      } else if (!hexToRgb(value)) {
        add('theme.colorInvalid', `رنگ توکن «${token}» در تم ${mode} کد هگز شش‌رقمی نیست`, `theme.colors.${mode}.${token}`);
      }
    }
    const pairs: [string, string][] = [
      ['ink', 'background'],
      ['ink', 'surface'],
      ['inkSoft', 'surface'],
      ['inkSoft', 'background'],
      ['onPrimary', 'primary'],
      ['primary', 'surface'],
      ['accentInk', 'accentSoft'],
    ];
    for (const [fg, bg] of pairs) {
      if (colors[fg] && colors[bg]) {
        const ratio = contrast(colors[fg], colors[bg]);
        if (ratio !== null && ratio < 4.5) {
          add('theme.contrast', `کنتراست ${fg}/${bg} در تم ${mode} کم است`, `theme.colors.${mode}.${fg}`);
        }
      }
    }
  }
  for (const token of SPACING_TOKENS) {
    if (!(token in ir.theme.spacing)) add('theme.tokenMissing', `توکن spacing.${token} نیست`, `theme.spacing.${token}`);
  }
  for (const token of RADIUS_TOKENS) {
    if (!(token in ir.theme.radius)) add('theme.tokenMissing', `توکن radius.${token} نیست`, `theme.radius.${token}`);
  }
  for (const token of FONT_SIZE_TOKENS) {
    if (!(token in ir.theme.fontSizes)) add('theme.tokenMissing', `توکن fontSizes.${token} نیست`, `theme.fontSizes.${token}`);
  }
  for (const token of FONT_WEIGHT_TOKENS) {
    if (!(token in ir.theme.weights)) add('theme.tokenMissing', `توکن weights.${token} نیست`, `theme.weights.${token}`);
  }

  // i18n default
  const defaultStrings = ir.i18n.strings[ir.i18n.defaultLocale] ?? {};
  const usedKeys = new Set<string>();
  const checkKey = (key: unknown, path: string): string | null => {
    if (typeof key !== 'string' || !key) return null;
    const has = Object.prototype.hasOwnProperty.call(defaultStrings, key);
    if (!has) add('i18n.missingKey', `متن «${key}» در زبان پیش‌فرض پیدا نشد`, path);
    usedKeys.add(key);
    return has ? defaultStrings[key] : key;
  };
  if (!ir.i18n.locales.some((l) => l.code === ir.i18n.defaultLocale)) {
    add('i18n.defaultLocale', 'زبان پیش‌فرض در فهرست زبان‌ها نیست', 'i18n.defaultLocale');
  }

  // data
  const tables = new Map<string, (typeof ir.data.tables)[number]>();
  const tableNames = new Set<string>();
  for (const table of ir.data.tables) {
    if (!table.id || tables.has(table.id)) {
      add('table.duplicateId', 'شناسه‌ی جدول تکراری یا خالی است', `data.tables.${table.id}`);
    }
    tables.set(table.id, table);
    if (!table.name || tableNames.has(table.name)) {
      add('table.duplicateName', 'نام جدول تکراری یا خالی است', `data.tables.${table.id}`);
    }
    tableNames.add(table.name);
    const colNames = new Set(table.columns.map((c) => c.name));
    if (!colNames.has('id')) add('table.idColumn', 'هر جدول به ستون id نیاز دارد', `data.tables.${table.id}`);
    for (const [ri, row] of table.rows.entries()) {
      for (const key of Object.keys(row)) {
        if (!colNames.has(key)) add('row.unknownColumn', `ستون «${key}» در جدول نیست`, `data.tables.${table.id}.rows[${ri}]`);
      }
      for (const col of table.columns) {
        const val = row[col.name];
        if (val === undefined) continue;
        const ok = (() => {
          switch (col.dataType) {
            case 'text':
            case 'image':
            case 'select':
              return typeof val === 'string';
            case 'number':
              return typeof val === 'number';
            case 'money':
              return typeof val === 'number' && val >= 0;
            case 'bool':
              return typeof val === 'boolean';
            case 'date':
              return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
            case 'relation': {
              const target = col.relationTableId ? tables.get(col.relationTableId) : null;
              return !!target && typeof val === 'string' && target.rows.some((r) => r.id === val);
            }
            default:
              return false;
          }
        })();
        if (!ok) add('row.type', `مقدار ستون «${col.name}» با نوع ${col.dataType} نمی‌خواند`, `data.tables.${table.id}.rows[${ri}]`);
      }
      if (typeof row.id !== 'string' || !row.id) {
        add('row.id', 'شناسه‌ی ردیف باید متن غیرخالی باشد', `data.tables.${table.id}.rows[${ri}]`);
      }
    }
  }

  const appState = new Map<string, (typeof ir.logic.appState)[number]>();
  for (const st of ir.logic.appState) appState.set(st.name, st);
  const workflowIds = new Set(ir.logic.workflows.map((w) => w.id));

  const allNodes = new Map<string, Node>();
  let duplicateNodeCount = 0;

  for (const page of ir.pages) {
    const pageState = new Map(page.state.map((s) => [s.name, s]));
    const stateHas = (name: string) => appState.has(name) || pageState.has(name);
    const stateKind = (name: string) => appState.get(name)?.kind ?? pageState.get(name)?.kind;
    const pageStateKind = (name: string) => pageState.get(name)?.kind ?? appState.get(name)?.kind;

    if (page.titleKey) checkKey(page.titleKey, `pages.${page.id}.titleKey`);

    const walk = (node: Node, path: string, inList: boolean, listCols: Set<string> | null) => {
      if (!node.id) add('node.emptyId', 'شناسه‌ی جزء خالی است', path);
      if (allNodes.has(node.id)) {
        duplicateNodeCount += 1;
        if (duplicateNodeCount <= 3) {
          add('node.duplicateId', `شناسه‌ی جزء «${node.id}» تکراری است`, path);
        }
      }
      allNodes.set(node.id, node);
      if (!NODE_KINDS.includes(node.type)) {
        add('node.unknownKind', `نوع جزء «${node.type}» پشتیبانی نمی‌شود`, path);
        return;
      }
      const prop = (key: string) => node.props[key];
      const propStr = (key: string) => (typeof node.props[key] === 'string' ? (node.props[key] as string) : undefined);

      const visible = prop('visibleWhen');
      if (visible !== undefined) {
        if (visible && typeof visible === 'object' && !Array.isArray(visible)) {
          const obj = visible as Record<string, Json>;
          const stateName = obj.state;
          if (typeof stateName !== 'string' || !stateHas(stateName)) {
            add('visibleWhen.stateBroken', 'شرط نمایش به استیت موجود اشاره نمی‌کند', path);
          } else if (!valueMatchesKind(obj.equals, stateKind(stateName) ?? '')) {
            add('visibleWhen.type', 'مقدار مقایسه با نوع استیت نمی‌خواند', path);
          }
        } else {
          add('visibleWhen.invalid', 'visibleWhen باید شیء با state و equals باشد', path);
        }
      }

      for (const key of ['color', 'background', 'borderColor']) {
        const v = prop(key);
        if (v === undefined) continue;
        if (typeof v !== 'string') {
          add('prop.type', `مقدار «${key}» باید نام توکن باشد`, path);
        } else if (v.startsWith('#')) {
          add('color.notToken', `رنگ دستی «${v}» در «${key}» مجاز نیست`, path);
        } else if (v !== 'transparent' && !COLOR_TOKENS.includes(v)) {
          add('color.unknownToken', `توکن رنگ «${v}» در «${key}» شناخته‌شده نیست`, path);
        }
      }
      for (const key of ['padding', 'gap', 'size', 'space']) {
        const v = prop(key);
        if (v !== undefined && (typeof v !== 'string' || !SPACING_TOKENS.includes(v))) {
          add('prop.tokenUnknown', `توکن «${String(v)}» برای «${key}» شناخته‌شده نیست`, path);
        }
      }
      if (prop('radius') !== undefined) {
        const v = prop('radius');
        if (typeof v !== 'string' || !RADIUS_TOKENS.includes(v)) {
          add('prop.tokenUnknown', 'توکن گردی شناخته‌شده نیست', path);
        }
      }

      const noChildren = () => {
        if (node.children.length > 0) add('node.unexpectedChildren', `جزء ${node.type} نمی‌تواند فرزند داشته باشد`, path);
      };
      const checkBinding = (bind: string, kind: string) => {
        if (inList) {
          if (!listCols || !listCols.has(bind)) {
            add(`${kind}.bindBroken`, `ستون «${bind}» در جدول این فهرست نیست`, path);
          }
          return;
        }
        const ds = propStr('dataSource');
        const table = ds ? tables.get(ds) : null;
        if (!ds) add('binding.outsideList', 'bind بیرون از فهرست به dataSource و itemState نیاز دارد', path);
        else if (!table) add('binding.dataSourceBroken', `جدول «${ds}» پیدا نشد`, path);
        else if (!table.columns.some((c) => c.name === bind)) {
          add(`${kind}.bindBroken`, `ستون «${bind}» در جدول «${ds}» نیست`, path);
        }
        const ist = propStr('itemState');
        if (!ist) add('binding.itemState', 'bind بیرون از فهرست به itemState نیاز دارد', path);
        else if (!stateHas(ist)) add('binding.stateBroken', 'استیت انتخاب ردیف وجود ندارد', path);
        else if (pageStateKind(ist) !== 'string') add('binding.stateType', 'استیت انتخاب ردیف باید string باشد', path);
      };

      switch (node.type) {
        case 'Column':
        case 'Row':
        case 'Box':
        case 'Card':
        case 'Form': {
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          if (node.type === 'Form') {
            if (!node.children.length) add('form.empty', 'فرم باید دست‌کم یک فیلد داشته باشد', path);
            const sw = propStr('submitWorkflowId');
            const wf = ir.logic.workflows.find((w) => w.id === sw);
            if (!wf) add('form.submitBroken', 'ورک‌فلو‌ی ارسال فرم پیدا نشد', path);
            else if (wf.trigger !== 'submit') add('form.submitTrigger', 'ورک‌فلو‌ی ارسال فرم باید submit باشد', path);
            if (propStr('submitLabelKey')) checkKey(propStr('submitLabelKey'), path);
            else add('form.submitLabel', 'فرم به برچسب دکمه‌ی ارسال نیاز دارد', path);
          }
          node.children.forEach((c, i) => walk(c, `${path}.${c.id || i}`, inList, listCols));
          break;
        }
        case 'TopBar':
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          else add('topbar.title', 'نوار بالا به عنوان نیاز دارد', path);
          noChildren();
          break;
        case 'BottomNav': {
          const tabs = prop('tabs');
          if (!Array.isArray(tabs) || tabs.length === 0) {
            add('bottomNav.tabs', 'ناوبری پایین به فهرست تب‌ها نیاز دارد', path);
          } else {
            for (const raw of tabs) {
              const tab = raw as Record<string, Json>;
              if (typeof tab.pageId !== 'string' || !pageIds.has(tab.pageId)) {
                add('bottomNav.pageBroken', 'تب به صفحه‌ی موجود اشاره نمی‌کند', path);
              }
              checkKey(tab.labelKey, path);
              if (typeof tab.icon !== 'string' || !ICONS.includes(tab.icon)) {
                add('bottomNav.icon', 'آیکون تب شناخته‌شده نیست', path);
              }
            }
          }
          noChildren();
          break;
        }
        case 'Text': {
          const hasKey = propStr('textKey') !== undefined;
          const bind = propStr('bind');
          if (hasKey && bind !== undefined) add('text.ambiguous', 'متن نمی‌تواند هم‌زمان textKey و bind داشته باشد', path);
          else if (!hasKey && bind === undefined) add('text.missing', 'متن به textKey یا bind نیاز دارد', path);
          else if (hasKey) checkKey(propStr('textKey'), path);
          else if (bind !== undefined) {
            checkBinding(bind, 'text');
          }
          if (propStr('fontSize') !== undefined && !FONT_SIZE_TOKENS.includes(propStr('fontSize')!)) {
            add('prop.enum', 'اندازه‌ی فونت شناخته‌شده نیست', path);
          }
          if (propStr('weight') !== undefined && !FONT_WEIGHT_TOKENS.includes(propStr('weight')!)) {
            add('prop.enum', 'وزن فونت شناخته‌شده نیست', path);
          }
          noChildren();
          break;
        }
        case 'Button':
          if (propStr('labelKey')) checkKey(propStr('labelKey'), path);
          else add('button.label', 'دکمه به برچسب نیاز دارد', path);
          if (propStr('style') && !['primary', 'secondary', 'ghost', 'soft', 'danger'].includes(propStr('style')!)) {
            add('prop.enum', 'سبک دکمه شناخته‌شده نیست', path);
          }
          if (propStr('icon') && !ICONS.includes(propStr('icon')!)) {
            add('prop.enum', 'آیکون دکمه شناخته‌شده نیست', path);
          }
          if (propStr('a11yLabelKey')) checkKey(propStr('a11yLabelKey'), path);
          noChildren();
          break;
        case 'TextField': {
          if (propStr('labelKey')) checkKey(propStr('labelKey'), path);
          else add('field.label', 'ورودی به برچسب نیاز دارد', path);
          if (propStr('placeholderKey')) checkKey(propStr('placeholderKey'), path);
          const sk = propStr('stateKey');
          if (!sk || !stateHas(sk)) add('field.stateBroken', 'ورودی به استیت موجود اشاره نمی‌کند', path);
          else if (pageStateKind(sk) !== 'string') add('field.stateType', 'استیت ورودی متن باید string باشد', path);
          if (!['text', 'phone', 'number', 'email'].includes(propStr('keyboard') ?? '')) {
            add('field.keyboard', 'نوع کیبورد شناخته‌شده نیست', path);
          }
          noChildren();
          break;
        }
        case 'Select': {
          if (propStr('labelKey')) checkKey(propStr('labelKey'), path);
          else add('select.label', 'انتخاب‌گر به برچسب نیاز دارد', path);
          const sk = propStr('stateKey');
          if (!sk || !stateHas(sk)) add('select.stateBroken', 'انتخاب‌گر به استیت موجود اشاره نمی‌کند', path);
          const options = prop('options');
          if (!Array.isArray(options) || options.length === 0) {
            add('select.options', 'انتخاب‌گر به گزینه نیاز دارد', path);
          } else {
            for (const opt of options) {
              const o = opt as Record<string, Json>;
              if (typeof o.value !== 'string' || typeof o.labelKey !== 'string') {
                add('select.option', 'گزینه به value و labelKey نیاز دارد', path);
              } else checkKey(o.labelKey, path);
            }
          }
          noChildren();
          break;
        }
        case 'Image': {
          const bind = propStr('bind');
          if (bind !== undefined) checkBinding(bind, 'image');
          else if (!propStr('assetId') || !ir.assets.some((a) => a.id === propStr('assetId'))) {
            add('image.assetBroken', 'تصویر به دارایی موجود اشاره نمی‌کند', path);
          }
          if (prop('width') !== undefined) {
            const w = prop('width');
            if (typeof w !== 'number' || w < 16 || w > 480) {
              add('prop.type', 'عرض تصویر باید عددی بین ۱۶ و ۴۸۰ باشد', path);
            }
          }
          if (propStr('altKey')) checkKey(propStr('altKey'), path);
          else add('image.alt', 'تصویر به متن جایگزین نیاز دارد', path);
          noChildren();
          break;
        }
        case 'List':
        case 'Grid': {
          const tableId = propStr('dataSource');
          const table = tableId ? tables.get(tableId) : null;
          if (!table) add('list.dataSourceBroken', 'منبع داده‌ی فهرست پیدا نشد', path);
          if (propStr('emptyTextKey')) checkKey(propStr('emptyTextKey'), path);
          if (node.type === 'Grid') {
            const cols = prop('columns');
            if (typeof cols !== 'number' || cols < 1 || cols > 4) {
              add('grid.columns', 'تعداد ستون‌های گرید باید بین ۱ تا ۴ باشد', path);
            }
          }
          if (node.children.length !== 1) {
            add('list.template', 'فهرست و گرید باید دقیقاً یک قالب ردیف داشته باشند', path);
          }
          const cols = table ? new Set(table.columns.map((c) => c.name)) : new Set<string>();
          node.children.forEach((c) => walk(c, `${path}.${c.id}`, true, cols));
          break;
        }
        case 'Badge':
          if (propStr('labelKey')) checkKey(propStr('labelKey'), path);
          else if (propStr('bind')) {
            checkBinding(propStr('bind')!, 'badge');
          } else add('badge.label', 'نشان به متن نیاز دارد', path);
          noChildren();
          break;
        case 'Divider':
        case 'Spacer':
          noChildren();
          break;
        case 'Banner':
          if (propStr('textKey')) checkKey(propStr('textKey'), path);
          else add('banner.text', 'اعلان به متن نیاز دارد', path);
          noChildren();
          break;
        case 'Cart':
          for (const key of ['emptyTextKey', 'totalLabelKey']) {
            if (propStr(key)) checkKey(propStr(key), path);
            else add('cart.prop', `سبد به ${key} نیاز دارد`, path);
          }
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          if (propStr('checkoutLabelKey')) checkKey(propStr('checkoutLabelKey'), path);
          if (propStr('checkoutWorkflowId') && !workflowIds.has(propStr('checkoutWorkflowId')!)) {
            add('cart.checkoutBroken', 'ورک‌فلو‌ی رفتن به فرم سفارش پیدا نشد', path);
          }
          if (!appState.has('cartItems')) add('cart.stateMissing', 'جزء سبد به استیت cartItems نیاز دارد', path);
          noChildren();
          break;
        case 'Section':
        case 'Stack':
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          break;
        case 'Skeleton':
          noChildren();
          break;
        case 'EmptyState':
        case 'ErrorState':
          if (propStr('textKey')) checkKey(propStr('textKey'), path);
          if (propStr('actionLabelKey')) checkKey(propStr('actionLabelKey'), path);
          noChildren();
          break;
        case 'NumberField':
        case 'DateField':
        case 'Toggle':
        case 'Slider':
        case 'RadioGroup':
        case 'FileField': {
          if (propStr('labelKey')) checkKey(propStr('labelKey'), path);
          else add('input.label', `ورودی ${node.type} به برچسب نیاز دارد`, path);
          const sk = propStr('stateKey');
          if (sk) {
            if (!stateHas(sk)) add('binding.stateBroken', `استیت «${sk}» برای ورودی وجود ندارد`, path);
            else if (node.type === 'Toggle' && stateKind(sk) !== 'bool') {
              add('binding.stateType', 'استیت کلید روشن/خاموش باید bool باشد', path);
            } else if (node.type === 'NumberField' || node.type === 'Slider') {
              if (stateKind(sk) !== 'number') add('binding.stateType', 'استیت ورودی عدد باید number باشد', path);
            } else if ((node.type === 'DateField' || node.type === 'RadioGroup' || node.type === 'FileField') && stateKind(sk) !== 'string') {
              add('binding.stateType', 'استیت این ورودی باید string باشد', path);
            }
          }
          if (node.type === 'Slider' && propStr('min') === undefined) { /* optional */ }
          if (node.type === 'NumberField') {
            const min = prop('min');
            const max = prop('max');
            if (min !== undefined && typeof min !== 'number') add('prop.type', 'حداقل عدد باید عدد باشد', path);
            if (max !== undefined && typeof max !== 'number') add('prop.type', 'حداکثر عدد باید عدد باشد', path);
            if (typeof min === 'number' && typeof max === 'number' && min > max) add('prop.range', 'حداقل نباید از حداکثر بیشتر باشد', path);
          }
          if (node.type === 'Slider') {
            const min = prop('min') ?? 0;
            const max = prop('max') ?? 100;
            if (typeof min !== 'number' || typeof max !== 'number' || min >= max) add('prop.range', 'بازه‌ی اسلایدر معتبر نیست', path);
          }
          if (node.type === 'RadioGroup') {
            const opts = prop('options');
            if (!Array.isArray(opts) || opts.length < 2) add('radio.options', 'گروه رادیویی به دست‌کم دو گزینه نیاز دارد', path);
            else opts.forEach((o) => { if (o && typeof o === 'object' && typeof (o as any).labelKey === 'string') checkKey((o as any).labelKey, path); });
          }
          noChildren();
          break;
        }
        case 'Video':
        case 'Audio': {
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          if (propStr('assetId') && !ir.assets.some((a) => a.id === propStr('assetId'))) {
            add('media.assetBroken', 'فایل رسانه‌ای در دارایی‌ها نیست', path);
          }
          if (!propStr('assetId') && !propStr('titleKey')) {
            add('media.empty', 'رسانه به فایل یا عنوان نیاز دارد', path);
          }
          noChildren();
          break;
        }
        case 'Chart': {
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          const values = prop('values');
          if (values !== undefined && (!Array.isArray(values) || values.some((v) => typeof v !== 'number'))) {
            add('chart.values', 'مقادیر نمودار باید فهرست عدد باشد', path);
          }
          const ds = propStr('dataSource');
          if (ds && !tables.has(ds)) add('chart.dataSourceBroken', 'جدول نمودار پیدا نشد', path);
          if (!Array.isArray(values) && !ds) add('chart.empty', 'نمودار به مقادیر یا جدول داده نیاز دارد', path);
          const kind = propStr('chartType') ?? 'bar';
          if (!['bar', 'line'].includes(kind)) add('chart.kind', 'نوع نمودار باید bar یا line باشد', path);
          noChildren();
          break;
        }
        case 'Calendar': {
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          const cal = propStr('calendar') ?? 'jalali';
          if (!['jalali', 'gregorian'].includes(cal)) add('calendar.kind', 'تقویم باید شمسی یا میلادی باشد', path);
          const sk = propStr('stateKey');
          if (sk && !stateHas(sk)) add('binding.stateBroken', 'استیت تاریخ تقویم وجود ندارد', path);
          noChildren();
          break;
        }
        case 'CameraCapture':
        case 'GalleryPicker':
        case 'FilePicker':
        case 'ShareButton': {
          if (propStr('labelKey')) checkKey(propStr('labelKey'), path);
          const needKind = node.type === 'CameraCapture' ? 'camera' : node.type === 'GalleryPicker' ? 'gallery' : node.type === 'FilePicker' ? 'file' : 'share';
          if (!ir.native.capabilities.some((c) => c.enabled && c.kind === needKind)) {
            add('native.missingForNode', `جزء ${node.type} به قابلیت روشن «${needKind}» نیاز دارد`, path);
          }
          const sk = propStr('stateKey');
          if (sk && !stateHas(sk)) add('binding.stateBroken', 'استیت جزء رسانه‌ای وجود ندارد', path);
          noChildren();
          break;
        }
        case 'LocationMap':
        case 'SensorMonitor':
        case 'NotificationPanel':
        case 'PaymentPanel': {
          if (propStr('titleKey')) checkKey(propStr('titleKey'), path);
          const needKind = node.type === 'LocationMap' ? 'location' : node.type === 'SensorMonitor' ? 'sensor' : node.type === 'NotificationPanel' ? 'notifications' : 'payment';
          if (!ir.native.capabilities.some((c) => c.enabled && c.kind === needKind)) {
            add('native.missingForNode', `جزء ${node.type} به قابلیت روشن «${needKind}» نیاز دارد`, path);
          }
          noChildren();
          break;
        }
        default:
          break;
      }

      for (const [event, wfId] of Object.entries(node.events)) {
        if (!['tap', 'rowTap'].includes(event)) {
          add('event.unknown', `رویداد «${event}» پشتیبانی نمی‌شود`, path);
          continue;
        }
        if (event === 'rowTap' && !['List', 'Grid'].includes(node.type)) {
          add('event.rowTapKind', 'رویداد rowTap فقط روی فهرست یا گرید مجاز است', path);
        }
        const wf = ir.logic.workflows.find((w) => w.id === wfId);
        if (!wf) add('event.workflowBroken', `ورک‌فلو‌ی «${wfId}» وجود ندارد`, path);
        else {
          if (wf.trigger !== event) add('event.triggerMismatch', `ورک‌فلو‌ی «${wfId}» برای ${event} نیست`, path);
          if (wf.sourceId && wf.sourceId !== node.id) add('event.sourceMismatch', `منبع ورک‌فلو‌ی «${wfId}» نمی‌خواند`, path);
        }
      }
    };
    walk(page.root, `pages.${page.id}`, false, null);
  }

  // logic
  for (const [i, wf] of ir.logic.workflows.entries()) {
    const path = `logic.workflows[${i}]`;
    if (!['tap', 'rowTap', 'submit', 'init', 'appStart', 'timer'].includes(wf.trigger)) {
      add('workflow.trigger', `نوع رویداد ورک‌فلو«${wf.trigger}» شناخته نشده است`, `${path}.trigger`);
    }
    if (wf.sourceId && !allNodes.has(wf.sourceId)) {
      add('workflow.sourceBroken', `منبع ورک‌فلو‌ی «${wf.id}» پیدا نشد`, `${path}.sourceId`);
    } else if (!wf.sourceId && ['tap', 'rowTap'].includes(wf.trigger)) {
      add('workflow.sourceMissing', 'ورک‌فلو‌ی لمسی به sourceId نیاز دارد', `${path}.sourceId`);
    }
    for (const [si, step] of wf.steps.entries()) {
      const sp = `${path}.steps[${si}]`;
      const ops = [
        'navigate',
        'navigateBack',
        'state.set',
        'cart.add',
        'cart.inc',
        'cart.dec',
        'cart.remove',
        'cart.clear',
        'selectProduct',
        'order.submit',
        'toast',
        'workflow.call',
        'state.toggle',
        'state.add',
        'state.calc',
        'delay',
      ];
      if (!ops.includes(step.op)) {
        add('workflow.op', `عملیات «${step.op}» پشتیبانی نمی‌شود`, `${sp}.op`);
        continue;
      }
      switch (step.op) {
        case 'navigate':
          if (typeof step.params.pageId !== 'string' || !pageIds.has(step.params.pageId)) {
            add('step.pageBroken', 'مقصد ناوبری پیدا نشد', `${sp}.params.pageId`);
          }
          break;
        case 'state.toggle': {
          const name = step.params.name;
          if (typeof name !== 'string' || !(appState.has(name) || ir.pages.some((p) => p.state.some((s) => s.name === name)))) {
            add('step.stateBroken', 'استیت state.toggle وجود ندارد', sp);
          } else if ((appState.get(name)?.kind ?? ir.pages.flatMap((p) => p.state).find((s) => s.name === name)?.kind) !== 'bool') {
            add('step.typeMismatch', 'استیت state.toggle باید bool باشد', sp);
          }
          break;
        }
        case 'state.add': {
          const name = step.params.name;
          if (typeof name !== 'string' || !(appState.has(name) || ir.pages.some((p) => p.state.some((s) => s.name === name)))) {
            add('step.stateBroken', 'استیت state.add وجود ندارد', sp);
          } else if ((appState.get(name)?.kind ?? ir.pages.flatMap((p) => p.state).find((s) => s.name === name)?.kind) !== 'number') {
            add('step.typeMismatch', 'استیت state.add باید number باشد', sp);
          } else if (step.params.value !== undefined && typeof step.params.value !== 'number') {
            add('step.typeMismatch', 'مقدار state.add باید عدد باشد', sp);
          }
          break;
        }
        case 'state.calc': {
          const target = step.params.target ?? step.params.name;
          const allStates = [...ir.logic.appState, ...ir.pages.flatMap((p) => p.state)];
          const findState = (n: unknown) => allStates.find((s) => s.name === n);
          if (typeof target !== 'string' || !findState(target)) add('step.stateBroken', 'استیت مقصد محاسبه پیدا نشد', sp);
          else if (findState(target)?.kind !== 'number') add('step.typeMismatch', 'استیت مقصد محاسبه باید number باشد', sp);
          for (const key of ['left', 'right']) {
            const v = step.params[key];
            if (typeof v !== 'number') {
              if (typeof v !== 'string' || !findState(v) || findState(v)?.kind !== 'number') {
                add('step.typeMismatch', `ورودی ${key} محاسبه باید عدد یا استیت عددی باشد`, sp);
              }
            }
          }
          if (step.params.operator !== undefined && !['add', 'sub', 'mul', 'div'].includes(String(step.params.operator))) {
            add('step.calcOperator', 'عملگر محاسبه باید add، sub، mul یا div باشد', sp);
          }
          break;
        }
        case 'delay': {
          if (step.params.ms !== undefined && (typeof step.params.ms !== 'number' || step.params.ms < 0 || step.params.ms > 60000)) {
            add('step.delay', 'زمان تایمر باید بین ۰ تا ۶۰ ثانیه باشد', sp);
          }
          break;
        }
        case 'state.set': {
          const name = step.params.name;
          if (typeof name !== 'string' || !(appState.has(name) || ir.pages.some((p) => p.state.some((s) => s.name === name)))) {
            add('step.stateBroken', 'استیت state.set وجود ندارد', sp);
          } else {
            const kind = appState.get(name)?.kind ?? ir.pages.flatMap((p) => p.state).find((s) => s.name === name)?.kind ?? '';
            if (!valueMatchesKind(step.params.value, kind)) add('step.typeMismatch', 'مقدار state.set با نوع استیت نمی‌خواند', sp);
          }
          break;
        }
        case 'cart.add':
        case 'cart.inc':
        case 'cart.dec':
        case 'cart.remove':
          if (!appState.has('cartItems')) add('step.stateBroken', 'استیت cartItems برای عملیات سبد وجود ندارد', sp);
          if (step.op === 'cart.add' && !appState.has('selectedProductId')) {
            add('step.stateBroken', 'استیت selectedProductId برای افزودن به سبد وجود ندارد', sp);
          }
          break;
        case 'cart.clear':
          if (!appState.has('cartItems')) add('step.stateBroken', 'استیت cartItems وجود ندارد', sp);
          break;
        case 'selectProduct':
          if (!appState.has('selectedProductId')) add('step.stateBroken', 'استیت selectedProductId وجود ندارد', sp);
          break;
        case 'order.submit':
          for (const [name, kind] of [['orderPlaced', 'bool'], ['cartItems', 'list']] as const) {
            if (!appState.has(name)) add('step.stateBroken', `استیت ${name} وجود ندارد`, sp);
            else if (appState.get(name)?.kind !== kind) add('step.stateType', `استیت ${name} باید ${kind} باشد`, sp);
          }
          break;
        case 'toast':
          checkKey(step.params.messageKey, sp);
          break;
        case 'workflow.call':
          if (typeof step.params.workflowId !== 'string' || !workflowIds.has(step.params.workflowId)) {
            add('step.workflowBroken', 'ورک‌فلو‌ی فراخوانی‌شده وجود ندارد', sp);
          }
          break;
        default:
          break;
      }
    }
  }
  for (const [i, rule] of ir.logic.validations.entries()) {
    const path = `logic.validations[${i}]`;
    const fieldNode = allNodes.get(rule.fieldId);
    if (!fieldNode) add('validation.fieldBroken', `فیلد «${rule.fieldId}» پیدا نشد`, `${path}.fieldId`);
    else if (!['TextField', 'NumberField', 'DateField', 'Toggle', 'Slider', 'RadioGroup', 'FileField'].includes(fieldNode.type)) {
      add('validation.fieldKind', 'قانون اعتبارسنجی باید به یک ورودی اشاره کند', `${path}.fieldId`);
    }
    if (!['required', 'phone', 'minLength', 'maxLength', 'number', 'email', 'min', 'max', 'integer', 'jalaliDate', 'fileSize'].includes(rule.rule)) {
      add('validation.rule', `قانون «${rule.rule}» پشتیبانی نمی‌شود`, `${path}.rule`);
    }
    if (['min', 'max', 'fileSize'].includes(rule.rule) && typeof rule.param !== 'number') {
      add('validation.param', 'این قانون به مقدار عددی نیاز دارد', `${path}.param`);
    }
    if (['minLength', 'maxLength'].includes(rule.rule) && (typeof rule.param !== 'number' || rule.param < 1)) {
      add('validation.param', 'قانون طول به مقدار عددی مثبت نیاز دارد', `${path}.param`);
    }
    if (!rule.message.trim()) add('validation.message', 'پیام خطای قانون خالی است', `${path}.message`);
  }

  // navigation
  const navTabIds = new Set<string>();
  for (const [kind, tabs] of [['tabs', ir.navigation.tabs], ['drawer', ir.navigation.drawer]] as const) {
    const seenPages = new Set<string>();
    for (const tab of tabs) {
      if (!tab.id.trim() || navTabIds.has(tab.id)) {
        add('nav.duplicateId', 'شناسه‌ی آیتم ناوبری تکراری یا خالی است', `navigation.${kind}`);
      }
      navTabIds.add(tab.id);
      if (!pageIds.has(tab.pageId)) add('nav.pageBroken', 'آیتم ناوبری به صفحه‌ی موجود اشاره نمی‌کند', 'navigation');
      if (seenPages.has(tab.pageId)) add('nav.pageDuplicate', 'یک صفحه دو بار در ناوبری آمده است', 'navigation');
      seenPages.add(tab.pageId);
      if (!ICONS.includes(tab.icon)) add('nav.icon', 'آیکون ناوبری شناخته‌شده نیست', 'navigation');
      checkKey(tab.labelKey, 'navigation');
    }
  }
  const deeplinkIds = new Set<string>();
  const deeplinkPaths = new Set<string>();
  for (const link of ir.navigation.deeplinks) {
    if (!link.id.trim() || deeplinkIds.has(link.id)) add('deeplink.duplicateId', 'شناسه‌ی دیپ‌لینک تکراری یا خالی است', 'navigation.deeplinks');
    deeplinkIds.add(link.id);
    if (!link.path.startsWith('/')) add('deeplink.path', 'مسیر دیپ‌لینک باید با / شروع شود', 'navigation.deeplinks');
    if (deeplinkPaths.has(link.path)) add('deeplink.duplicatePath', 'مسیر دیپ‌لینک تکراری است', 'navigation.deeplinks');
    deeplinkPaths.add(link.path);
    if (!pageIds.has(link.pageId)) add('deeplink.pageBroken', 'دیپ‌لینک به صفحه‌ی موجود اشاره نمی‌کند', 'navigation.deeplinks');
  }
  if (ir.navigation.notFoundPageId && !pageIds.has(ir.navigation.notFoundPageId)) {
    add('nav.notFoundBroken', 'صفحه‌ی پیدا‌نشده به صفحه‌ی موجود اشاره نمی‌کند', 'navigation.notFoundPageId');
  }
  if (ir.navigation.transition && !['slide', 'fade', 'none'].includes(ir.navigation.transition)) {
    add('nav.transition', 'نوع گذار ناوبری باید slide، fade یا none باشد', 'navigation.transition');
  }

  // auth
  if (ir.auth) {
    if (!Array.isArray(ir.auth.methods) || ir.auth.methods.length === 0) {
      add('auth.methods', 'ورود به دست‌کم یک روش نیاز دارد', 'auth.methods');
    } else {
      if (ir.auth.methods.some((m) => !['phone', 'email', 'guest'].includes(m))) {
        add('auth.method', 'روش ورود پشتیبانی نمی‌شود', 'auth.methods');
      }
      if (new Set(ir.auth.methods).size !== ir.auth.methods.length) add('auth.method', 'روش ورود تکراری است', 'auth.methods');
    }
    if (!Number.isInteger(ir.auth.sessionTtlMins) || ir.auth.sessionTtlMins < 5 || ir.auth.sessionTtlMins > 10080) {
      add('auth.ttl', 'مدت نشست باید بین ۵ دقیقه تا یک هفته باشد', 'auth.sessionTtlMins');
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(ir.auth.userIdColumn)) add('auth.column', 'نام ستون کاربر معتبر نیست', 'auth.userIdColumn');
  }

  // api connectors
  if (ir.api) {
    const ids = new Set<string>();
    for (const [i, c] of ir.api.connectors.entries()) {
      const path = `api.connectors[${i}]`;
      if (!c.id.trim() || ids.has(c.id)) add('api.duplicateId', 'شناسه‌ی کانکتور تکراری یا خالی است', `$path.id`);
      ids.add(c.id);
      if (!/^https?:\/\//.test(c.baseUrl)) add('api.baseUrl', 'آدرس پایه‌ی کانکتور معتبر نیست', `${path}.baseUrl`);
      if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(c.method)) add('api.method', 'متد کانکتور پشتیبانی نمی‌شود', `${path}.method`);
      if (!['serverWins', 'clientWins', 'latest'].includes(c.conflictPolicy)) add('api.conflictPolicy', 'قانون تعارض کانکتور شناخته نشد', `${path}.conflictPolicy`);
      if (c.tableId && !tables.has(c.tableId)) add('api.tableBroken', 'جدول مقصد کانکتور پیدا نشد', `${path}.tableId`);
      if (c.vaultKey && !/^[A-Za-z0-9_-]{1,64}$/.test(c.vaultKey)) add('api.vaultKey', 'نام گاوصندوق توکن معتبر نیست', `${path}.vaultKey`);
      for (const [k, v] of Object.entries(c.headers)) {
        if (/authorization/i.test(k)) add('api.secretHeader', 'هدر Authorization نباید مقدار مستقیم داشته باشد؛ از ارجاع گاوصندوق استفاده کن', `${path}.headers.${k}`);
        if (looksLikeSecret(v)) add('api.secretHeader', 'مقدار هدر شبیه راز است؛ راز فقط در گاوصندوق می‌ماند', `${path}.headers.${k}`);
      }
    }
  }

  // native
  for (const [i, cap] of ir.native.capabilities.entries()) {
    const path = `native.capabilities[${i}]`;
    const required = REQUIRED_PERMISSIONS[cap.kind];
    if (!required) {
      add('native.unknownKind', `قابلیت نیتیو «${cap.kind}» شناخته‌شده نیست`, `${path}.kind`);
      continue;
    }
    if (!cap.reason.trim()) add('native.reason', 'قابلیت به دلیل انسانی نیاز دارد', `${path}.reason`);
    const expected = [...required].sort().join(',');
    const actual = [...cap.permissions].sort().join(',');
    if (!cap.enabled && cap.permissions.length > 0) {
      add('native.permissionWithoutCapability', 'قابلیت خاموش نمی‌تواند مجوز داشته باشد', `${path}.permissions`);
    } else if (cap.enabled && actual !== expected) {
      add('native.permissionMismatch', 'مجوزهای قابلیت دقیقاً نباید کم یا زیاد باشد', `${path}.permissions`);
    }
  }

  // assets
  for (const [i, asset] of ir.assets.entries()) {
    if (asset.path.includes('..') || asset.path.startsWith('/') || asset.path.includes('\\')) {
      add('asset.path', 'مسیر دارایی باید نسبی و امن باشد', `assets[${i}].path`);
    }
    if (!/^[0-9a-fA-F]{64}$/.test(asset.sha256)) {
      add('asset.sha256', 'هش دارایی باید ۶۴ رقم هگز باشد', `assets[${i}].sha256`);
    }
  }
  if (!['apk', 'aab', 'both'].includes(ir.output.outputType)) {
    add('output.type', 'نوع خروجی باید apk، aab یا both باشد', 'output.outputType');
  }
  if (!['debug', 'release'].includes(ir.output.signing)) {
    add('output.signing', 'نوع امضا باید debug یا release باشد', 'output.signing');
  }

  // translations across locales
  for (const locale of ir.i18n.locales) {
    if (locale.code === ir.i18n.defaultLocale) continue;
    const map = ir.i18n.strings[locale.code] ?? {};
    for (const key of usedKeys) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) {
        add('i18n.missingTranslation', `ترجمه‌ی «${key}» برای زبان ${locale.code} جا افتاده است`, `i18n.strings.${locale.code}.${key}`);
      }
    }
  }

  // کد سفارشی و جزء سفارشی (مرحله ۳۱)
  if (ir.custom) {
    const fileIds = new Set<string>();
    const fileNames = new Set<string>();
    for (const [i, file] of ir.custom.files.entries()) {
      const path = `custom.files[${i}]`;
      if (!file.id.trim() || fileIds.has(file.id)) add('custom.duplicateId', 'شناسه‌ی فایل سفارشی تکراری یا خالی است', `${path}.id`);
      fileIds.add(file.id);
      if (fileNames.has(file.fileName.toLowerCase())) add('custom.duplicateFileName', 'نام فایل سفارشی تکراری است', `${path}.fileName`);
      fileNames.add(file.fileName.toLowerCase());
      if (!customCapability(file.capability)) add('custom.capability', `قابلیت «${file.capability}» برای کد سفارشی شناخته نشد`, `${path}.capability`);
      for (const message of validateCustomFile(file)) add('custom.code', message, `${path}.code`);
      if (/ignore previous|system prompt/i.test(file.description)) add('custom.injection', 'توضیح کد سفارشی شبیه دستور پنهان است', `${path}.description`);
    }
    const componentIds = new Set<string>();
    const composables = new Set<string>();
    for (const [i, comp] of ir.custom.components.entries()) {
      const path = `custom.components[${i}]`;
      if (!comp.id.trim() || componentIds.has(comp.id)) add('custom.duplicateComponent', 'شناسه‌ی جزء سفارشی تکراری یا خالی است', `${path}.id`);
      componentIds.add(comp.id);
      if (composables.has(comp.composable)) add('custom.duplicateComposable', 'نام تابع Compose جزء سفارشی تکراری است', `${path}.composable`);
      composables.add(comp.composable);
      for (const message of validateCustomComponent(comp, ir)) add('custom.component', message, path);
    }
  }

  // افزونه‌های سیستم (مرحله ۳۲)
  if (ir.plugins) {
    const ids = new Set<string>();
    for (const [i, plugin] of ir.plugins.entries()) {
      const path = `plugins[${i}]`;
      if (!plugin.id.trim() || ids.has(plugin.id)) add('plugin.duplicateId', 'شناسه‌ی افزونه تکراری یا خالی است', `${path}.id`);
      ids.add(plugin.id);
      const manifest = pluginManifest(plugin.id);
      if (!manifest) {
        add('plugin.unknown', `افزونه‌ی «${plugin.id}» در کاتالوگ اعلام‌شده نیست`, `${path}.id`);
        continue;
      }
      if (!/^\d+\.\d+\.\d+$/.test(plugin.version)) add('plugin.version', 'نسخه‌ی افزونه باید سه‌بخشی باشد', `${path}.version`);
      for (const msg of validatePluginInstance(plugin)) add('plugin.invalid', msg, path);
    }
  }

  scanSecrets(ir, '', issues);
  return issues;
}

export function getPage(ir: ProjectIr, id: string): Page | undefined {
  return ir.pages.find((p) => p.id === id);
}

export function findNodeInPage(page: Page, id: string): Node | null {
  return findNode(page.root, id);
}

export function isNodeContainer(kind: string): boolean {
  return isContainer(kind);
}
