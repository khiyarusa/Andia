// کمک‌سازهای قالب‌های کامل Andia (مراحل ۳۳ تا ۳۹)
import shop from '../generated/shop-template.json';
import type {
  ApiModel,
  AuthModel,
  DataTable,
  I18nModel,
  NativeCapability,
  NavTab,
  Node,
  Page,
  ProjectIr,
  StateVar,
  Workflow,
} from '../ir/types';

const shopIr = shop as unknown as ProjectIr;

export interface TemplateSpec {
  id: string;
  nameFa: string;
  nameEn: string;
  packageSuffix: string;
  startPageId: string;
  pages: Page[];
  tables: DataTable[];
  workflows: Workflow[];
  appState: StateVar[];
  strings: Record<string, string>;
  tabs: { id: string; labelKey: string; pageId: string; icon: string }[];
  capabilities?: NativeCapability[];
  auth?: AuthModel;
  api?: ApiModel;
  validations?: import('../ir/types').ValidationRule[];
}

export function node(
  id: string,
  type: string,
  props: Record<string, import('../ir/types').Json> = {},
  children: Node[] = [],
  name?: string,
): Node {
  return { id, type, name: name ?? null, props, children, events: {} };
}

export function column(id: string, children: Node[], props: Record<string, import('../ir/types').Json> = {}): Node {
  return node(id, 'Column', { scroll: true, padding: 'lg', gap: 'md', ...props }, children, 'ریشه');
}

export function text(id: string, textKey: string, props: Record<string, import('../ir/types').Json> = {}): Node {
  return node(id, 'Text', { textKey, ...props });
}

export function titleBar(id: string, titleKey: string): Node {
  return node(id, 'TopBar', { titleKey });
}

export function button(id: string, labelKey: string, props: Record<string, import('../ir/types').Json> = {}): Node {
  return node(id, 'Button', { labelKey, ...props });
}

export function bottomNav(id: string, tabs: TemplateSpec['tabs']): Node {
  return node(id, 'BottomNav', { tabs: tabs.map((t) => ({ ...t })) });
}

export function page(id: string, title: string, titleKey: string, root: Node, state: StateVar[] = []): Page {
  return { id, route: `/${id.replace(/_/g, '-')}`, title, titleKey, state, root };
}

export function col(
  id: string,
  name: string,
  displayName: string,
  columns: [string, string, string][],
  rows: Record<string, import('../ir/types').Json>[],
): DataTable {
  return {
    id,
    name,
    displayName,
    columns: columns.map(([colId, colName, dataType]) => ({
      id: colId,
      name: colName,
      dataType,
      displayName: colName,
      relationTableId: null,
    })),
    rows,
    migration: { version: 1, steps: [] },
  };
}

export function state(id: string, name: string, kind: string, initial: import('../ir/types').Json): StateVar {
  return { id, name, kind, initial };
}

export function capability(kind: string, reason: string): NativeCapability {
  const perms: Record<string, string[]> = {
    camera: ['android.permission.CAMERA'],
    gallery: ['android.permission.READ_MEDIA_IMAGES'],
    location: ['android.permission.ACCESS_FINE_LOCATION'],
    notifications: ['android.permission.POST_NOTIFICATIONS'],
  };
  return {
    id: `cap_${kind}`,
    kind,
    enabled: true,
    permissions: perms[kind] ?? [],
    reason,
  };
}

export function buildTemplate(spec: TemplateSpec): ProjectIr {
  const nav: TemplateSpec['tabs'] = spec.tabs;
  const navTabs: NavTab[] = nav.map((t) => ({ ...t }));
  const strings: Record<string, string> = { ...spec.strings };
  for (const tab of navTabs) {
    strings[tab.labelKey] ??= tab.labelKey.split('.').pop() ?? tab.labelKey;
  }
  for (const wf of spec.workflows) {
    if (!wf.sourceId || !['tap', 'rowTap'].includes(wf.trigger)) continue;
    for (const pg of spec.pages) {
      for (const n of walkNodes(pg.root)) {
        if (n.id === wf.sourceId) n.events[wf.trigger] = wf.id;
      }
    }
  }
  const i18n: I18nModel = {
    defaultLocale: 'fa',
    locales: [{ code: 'fa', name: 'فارسی', dir: 'rtl' }],
    strings: { fa: strings },
  };
  const ir: ProjectIr = {
    schemaVersion: 1,
    app: {
      nameFa: spec.nameFa,
      nameEn: spec.nameEn,
      packageId: `ir.andia.${spec.packageSuffix}`,
      versionName: '1.0.0',
      versionCode: 1,
      startPageId: spec.startPageId,
      icon: null,
      minSdk: 26,
      targetSdk: 36,
    },
    theme: JSON.parse(JSON.stringify(shopIr.theme)),
    pages: spec.pages,
    navigation: {
      startPageId: spec.startPageId,
      tabs: navTabs,
      drawer: [],
      deeplinks: [],
      notFoundPageId: null,
      transition: 'slide',
    },
    data: { tables: spec.tables },
    logic: { appState: spec.appState, workflows: spec.workflows, validations: spec.validations ?? [] },
    native: { capabilities: spec.capabilities ?? [] },
    i18n,
    assets: [],
    output: { outputType: 'apk', signing: 'debug', report: null },
    ...(spec.auth ? { auth: spec.auth } : {}),
    ...(spec.api ? { api: spec.api } : {}),
  };
  return ir;
}

export function walkNodes(root: Node): Node[] {
  const out: Node[] = [];
  const walk = (n: Node) => {
    out.push(n);
    n.children.forEach(walk);
  };
  walk(root);
  return out;
}

export function summaryOf(ir: ProjectIr): { pages: number; tables: number; workflows: number; strings: number } {
  const nodes = ir.pages.flatMap((p) => walkNodes(p.root));
  return {
    pages: ir.pages.length,
    tables: ir.data.tables.length,
    workflows: ir.logic.workflows.length,
    strings: Object.keys(ir.i18n.strings[ir.i18n.defaultLocale] ?? {}).length + nodes.length * 0,
  };
}
