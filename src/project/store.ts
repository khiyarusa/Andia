// سیستم پروژه‌ی Andia (مرحله‌ی ۱۰): ذخیره‌ی اتمیک، پروژه‌های اخیر، چک‌پوینت، Diff و صادر/وارد.
// قرارداد: هر IR ورودی پیش از نوشتن اعتبارسنجی می‌شود؛ نوشتن یا کامل است یا قبلی دست‌نخورده می‌ماند.
import type { DiffEntry, ProjectIr } from '../ir/types';
import { containsSecret, validateIr } from '../ir/validate';

export const PROJECT_STORAGE_KEY = 'andia.project';
export const PROJECT_TEMP_KEY = 'andia.project.tmp';
export const RECENT_KEY = 'andia.recents';
export const CHECKPOINT_KEY = 'andia.checkpoints';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // دسترسی به حافظه‌ی مرورگر در محیط محدود ممکن نیست
  }
  return memoryStorage();
}

export interface ProjectMeta {
  name: string;
  packageId: string;
  versionName: string;
  updatedAtMs: number;
  fingerprint: string;
  pages: number;
  components: number;
}

export interface RecentProject {
  id: string;
  meta: ProjectMeta;
  savedAtMs: number;
}

export interface ProjectCheckpoint {
  id: string;
  name: string;
  fingerprint: string;
  auto: boolean;
  createdAtMs: number;
  pages: number;
  ir: ProjectIr;
}

export interface ImportReport {
  name: string;
  pages: number;
  components: number;
  tables: number;
  locales: number;
  schemaVersion: number;
}

export interface Bundle {
  format: 'andia-project';
  exportVersion: 1;
  schemaVersion: number;
  meta: ProjectMeta;
  ir: ProjectIr;
}

export function fingerprintIr(ir: ProjectIr): string {
  const text = JSON.stringify(ir);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ c, 0x85ebca6b) + i) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.repeat(4);
}

function countComponents(ir: ProjectIr): number {
  const walk = (n: ProjectIr['pages'][number]['root']): number =>
    1 + n.children.reduce((sum, c) => sum + walk(c), 0);
  return ir.pages.reduce((sum, p) => sum + walk(p.root), 0);
}

export function projectMeta(ir: ProjectIr): ProjectMeta {
  const issues = validateIr(ir);
  if (issues.length) throw new Error(issues[0].message);
  return {
    name: ir.app.nameFa,
    packageId: ir.app.packageId,
    versionName: ir.app.versionName,
    updatedAtMs: Date.now(),
    fingerprint: fingerprintIr(ir),
    pages: ir.pages.length,
    components: countComponents(ir),
  };
}

export class ProjectStore {
  private storage: StorageLike;
  constructor(storage?: StorageLike) {
    this.storage = storage ?? defaultStorage();
  }

  /** ذخیره‌ی اتمیک: نوشتن موقت، بررسی، سپس جایگزینی. */
  save(ir: ProjectIr, id = 'current'): ProjectMeta {
    const meta = projectMeta(ir);
    const text = JSON.stringify(ir);
    this.storage.setItem(`${PROJECT_TEMP_KEY}.${id}`, text);
    if (this.storage.getItem(`${PROJECT_TEMP_KEY}.${id}`) !== text) {
      this.storage.removeItem(`${PROJECT_TEMP_KEY}.${id}`);
      throw new Error('ذخیره‌ی پروژه ناقص ماند؛ نسخه‌ی قبلی سالم است.');
    }
    this.storage.setItem(`${PROJECT_STORAGE_KEY}.${id}`, text);
    this.storage.removeItem(`${PROJECT_TEMP_KEY}.${id}`);
    const recents = this.recents().filter((r) => r.id !== id);
    recents.unshift({ id, meta, savedAtMs: meta.updatedAtMs });
    this.storage.setItem(RECENT_KEY, JSON.stringify(recents.slice(0, 12)));
    return meta;
  }

  open(id = 'current'): ProjectIr | null {
    const text = this.storage.getItem(`${PROJECT_STORAGE_KEY}.${id}`);
    if (!text) return null;
    const parsed = parseProjectJson(text);
    if (!parsed.ok) return null;
    return parsed.ir;
  }

  /** بازیابی بعد از کرش: اگر ذخیره‌ی موقت سالم‌تر بود، همان برمی‌گردد. */
  recover(id = 'current'): { recovered: boolean; ir: ProjectIr | null } {
    const tmp = this.storage.getItem(`${PROJECT_TEMP_KEY}.${id}`);
    if (tmp) {
      this.storage.removeItem(`${PROJECT_TEMP_KEY}.${id}`);
      const parsed = parseProjectJson(tmp);
      if (parsed.ok) return { recovered: true, ir: parsed.ir };
    }
    const main = this.storage.getItem(`${PROJECT_STORAGE_KEY}.${id}`);
    if (main) {
      const parsed = parseProjectJson(main);
      if (parsed.ok) return { recovered: false, ir: parsed.ir };
    }
    return { recovered: false, ir: null };
  }

  recents(): RecentProject[] {
    try {
      const raw = this.storage.getItem(RECENT_KEY);
      return raw ? (JSON.parse(raw) as RecentProject[]) : [];
    } catch {
      return [];
    }
  }

  checkpoints(): ProjectCheckpoint[] {
    try {
      const raw = this.storage.getItem(CHECKPOINT_KEY);
      const list = raw ? (JSON.parse(raw) as ProjectCheckpoint[]) : [];
      return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch {
      return [];
    }
  }

  saveCheckpoint(ir: ProjectIr, name: string, auto = false, id?: string): ProjectCheckpoint {
    const meta = projectMeta(ir);
    const list = this.checkpoints();
    const cpId = id ?? `cp-${list.length + 1}-${meta.fingerprint.slice(0, 6)}`;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(cpId)) throw new Error('شناسه‌ی چک‌پوینت نامعتبر است');
    const cp: ProjectCheckpoint = {
      id: cpId,
      name: name.trim() || 'چک‌پوینت',
      fingerprint: meta.fingerprint,
      auto,
      createdAtMs: Date.now(),
      pages: meta.pages,
      ir: JSON.parse(JSON.stringify(ir)) as ProjectIr,
    };
    const next = [cp, ...list.filter((c) => c.id !== cpId)].slice(0, 40);
    this.storage.setItem(CHECKPOINT_KEY, JSON.stringify(next));
    return cp;
  }

  getCheckpoint(id: string): ProjectCheckpoint | null {
    return this.checkpoints().find((c) => c.id === id) ?? null;
  }
}

export function parseProjectJson(text: string): { ok: true; ir: ProjectIr } | { ok: false; error: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'ساختار فایل پروژه خراب است.' };
  }
  if (!value || typeof value !== 'object') return { ok: false, error: 'فایل پروژه ساختار درستی ندارد.' };
  const ir = value as ProjectIr;
  if (ir.schemaVersion !== 1) return { ok: false, error: 'نسخه‌ی این پروژه با این ابزار نمی‌خواند.' };
  if (!Array.isArray(ir.pages)) return { ok: false, error: 'فهرست صفحه‌ها در فایل پروژه نیست.' };
  const issues = validateIr(ir);
  if (issues.length) return { ok: false, error: issues[0].message };
  return { ok: true, ir };
}

/** Diff خوانا بین دو IR برای مقایسه‌ی دو چک‌پوینت. */
export function diffProjects(before: ProjectIr, after: ProjectIr): DiffEntry[] {
  const out: DiffEntry[] = [];
  if (before.app.nameFa !== after.app.nameFa) {
    out.push({
      kind: 'changed',
      path: 'app.nameFa',
      title: 'نام فارسی برنامه',
      before: before.app.nameFa,
      after: after.app.nameFa,
    });
  }
  if (before.app.packageId !== after.app.packageId) {
    out.push({
      kind: 'changed',
      path: 'app.packageId',
      title: 'شناسه‌ی بسته',
      before: before.app.packageId,
      after: after.app.packageId,
    });
  }
  const beforePages = new Map(before.pages.map((p) => [p.id, p]));
  const afterPages = new Map(after.pages.map((p) => [p.id, p]));
  for (const [id, page] of afterPages) {
    if (!beforePages.has(id)) {
      out.push({ kind: 'added', path: `pages.${id}`, title: `صفحه‌ی «${page.title}»`, pageId: id });
    }
  }
  for (const [id, page] of beforePages) {
    if (!afterPages.has(id)) {
      out.push({ kind: 'removed', path: `pages.${id}`, title: `صفحه‌ی «${page.title}»`, pageId: id });
    }
  }
  for (const [id, page] of afterPages) {
    const old = beforePages.get(id);
    if (!old) continue;
    if (old.title !== page.title) {
      out.push({
        kind: 'changed',
        path: `pages.${id}.title`,
        title: 'عنوان صفحه',
        before: old.title,
        after: page.title,
        pageId: id,
      });
    }
    const oldNodes = flattenNodes(old.root);
    const newNodes = flattenNodes(page.root);
    for (const [nid, node] of newNodes) {
      const prev = oldNodes.get(nid);
      if (!prev) {
        out.push({
          kind: 'added',
          path: `pages.${id}.nodes.${nid}`,
          title: `جزء «${node.name ?? node.type}»`,
          pageId: id,
          nodeId: nid,
        });
      } else {
        for (const key of Object.keys(node.props)) {
          if (JSON.stringify(prev.props[key]) !== JSON.stringify(node.props[key])) {
            out.push({
              kind: 'changed',
              path: `pages.${id}.nodes.${nid}.${key}`,
              title: `ویژگی «${key}»`,
              before: JSON.stringify(prev.props[key]),
              after: JSON.stringify(node.props[key]),
              pageId: id,
              nodeId: nid,
            });
          }
        }
      }
    }
    for (const [nid, node] of oldNodes) {
      if (!newNodes.has(nid)) {
        out.push({
          kind: 'removed',
          path: `pages.${id}.nodes.${nid}`,
          title: `جزء «${node.name ?? node.type}»`,
          pageId: id,
          nodeId: nid,
        });
      }
    }
  }
  const beforeStrings = before.i18n.strings[before.i18n.defaultLocale] ?? {};
  const afterStrings = after.i18n.strings[after.i18n.defaultLocale] ?? {};
  for (const key of Object.keys(afterStrings)) {
    if (beforeStrings[key] !== afterStrings[key]) {
      out.push({
        kind: beforeStrings[key] === undefined ? 'added' : 'changed',
        path: `i18n.${key}`,
        title: `متن «${key}»`,
        before: beforeStrings[key] ?? null,
        after: afterStrings[key],
      });
    }
  }
  for (const key of Object.keys(beforeStrings)) {
    if (!(key in afterStrings)) {
      out.push({
        kind: 'removed',
        path: `i18n.${key}`,
        title: `متن «${key}»`,
        before: beforeStrings[key],
        after: null,
      });
    }
  }
  for (const mode of ['light', 'dark'] as const) {
    for (const token of Object.keys(after.theme.colors[mode])) {
      if (before.theme.colors[mode][token] !== after.theme.colors[mode][token]) {
        out.push({
          kind: 'changed',
          path: `theme.${mode}.${token}`,
          title: `رنگ ${token} (${mode === 'light' ? 'روشن' : 'تاریک'})`,
          before: before.theme.colors[mode][token],
          after: after.theme.colors[mode][token],
        });
      }
    }
  }
  if (JSON.stringify(before.data) !== JSON.stringify(after.data)) {
    out.push({ kind: 'changed', path: 'data', title: 'داده‌های برنامه' });
  }
  if (JSON.stringify(before.logic) !== JSON.stringify(after.logic)) {
    out.push({ kind: 'changed', path: 'logic', title: 'منطق و ورک‌فلوها' });
  }
  if (JSON.stringify(before.native) !== JSON.stringify(after.native)) {
    out.push({ kind: 'changed', path: 'native', title: 'قابلیت‌های نیتیو' });
  }
  return out;
}

function flattenNodes(root: ProjectIr['pages'][number]['root']) {
  const map = new Map<string, ProjectIr['pages'][number]['root']>();
  const walk = (n: ProjectIr['pages'][number]['root']) => {
    map.set(n.id, n);
    n.children.forEach(walk);
  };
  walk(root);
  return map;
}

/** صادر کردن بسته‌ی پروژه بدون راز (اعتبارسنجی، هر راز را رد می‌کند). */
export function exportBundle(ir: ProjectIr): Bundle {
  const meta = projectMeta(ir);
  return { format: 'andia-project', exportVersion: 1, schemaVersion: ir.schemaVersion, meta, ir };
}

export function exportBundleText(ir: ProjectIr): string {
  return JSON.stringify(exportBundle(ir), null, 2);
}

export function importBundleText(text: string): { ir: ProjectIr; report: ImportReport } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('فایل انتخاب‌شده JSON سالم نیست.');
  }
  if (!value || typeof value !== 'object') throw new Error('بسته‌ی پروژه ساختار درستی ندارد.');
  const bundle = value as Partial<Bundle>;
  if (bundle.format !== undefined && bundle.format !== 'andia-project') {
    throw new Error('این فایل بسته‌ی پروژه‌ی Andia نیست.');
  }
  if (bundle.exportVersion !== undefined && bundle.exportVersion > 1) {
    throw new Error('این بسته با نسخه‌ی جدیدتری ساخته شده است.');
  }
  if (containsSecret(value)) throw new Error('در این بسته کلید یا رمز پیدا شد؛ پروژه‌ی Andia هیچ رازی را وارد نمی‌کند.');
  const ir = (bundle.ir ?? value) as ProjectIr;
  const issues = validateIr(ir);
  if (issues.length) throw new Error(`پروژه سالم نیست: ${issues[0].message}`);
  const meta = projectMeta(ir);
  return {
    ir,
    report: {
      name: meta.name,
      pages: meta.pages,
      components: meta.components,
      tables: ir.data.tables.length,
      locales: ir.i18n.locales.length,
      schemaVersion: ir.schemaVersion,
    },
  };
}
