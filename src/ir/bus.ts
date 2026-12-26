import type {
  Actor,
  BehaviorAction,
  BusErrorData,
  Checkpoint,
  Command,
  DiffEntry,
  ExecuteOptions,
  HistoryResult,
  Json,
  LogEntry,
  Node,
  Page,
  PreviewResult,
  ProjectIr,
  Transaction,
  TransactionResult,
  ValidationRule,
} from './types';
import { BusError } from './types';
import { COLOR_TOKENS, isNodeContainer, validateIr } from './validate';
import { validateCustomComponent, validateCustomFile } from '../custom/custom';
import { pluginManifest, validatePluginInstance, validatePluginSettings } from '../plugins/catalog';
import shopTemplateJson from '../generated/shop-template.json';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** جایگزینی کامل IR: کلیدهای اختیاری قدیمی که در نسخه‌ی تازه نیستند هم پاک می‌شوند. */
function replaceIr(target: ProjectIr, next: ProjectIr): void {
  const dst = target as unknown as Record<string, unknown>;
  const src = next as unknown as Record<string, unknown>;
  for (const key of Object.keys(dst)) {
    if (!(key in src)) delete dst[key];
  }
  for (const key of Object.keys(src)) {
    dst[key] = clone(src[key]);
  }
}

function fingerprintIr(ir: ProjectIr): string {
  const text = JSON.stringify(ir);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ c, 0x85ebca6b) + i) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.repeat(4).slice(0, 64);
}

function nowMs(): number {
  return Date.now();
}

function looksSensitive(s: string): boolean {
  const prefixed = (prefix: string, minLen: number) => {
    let idx = s.indexOf(prefix);
    while (idx >= 0) {
      const rest = s.slice(idx + prefix.length);
      let count = 0;
      for (const ch of rest.slice(0, minLen)) if (/[A-Za-z0-9]/.test(ch)) count += 1;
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

function safeTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return 'عملیات';
  if (looksSensitive(trimmed)) return 'عملیات';
  return trimmed.length > 120 ? `${trimmed.slice(0, 117)}…` : trimmed;
}

function findNode(node: Node, id: string): Node | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function findParentId(node: Node, id: string): string | null {
  for (const child of node.children) {
    if (child.id === id) return node.id;
    const found = findParentId(child, id);
    if (found) return found;
  }
  return null;
}

function removeNode(parent: Node, id: string): Node | null {
  const idx = parent.children.findIndex((c) => c.id === id);
  if (idx >= 0) return parent.children.splice(idx, 1)[0];
  for (const child of parent.children) {
    const found = removeNode(child, id);
    if (found) return found;
  }
  return null;
}

function collectSubtree(node: Node, out: string[] = []): string[] {
  out.push(node.id);
  node.children.forEach((c) => collectSubtree(c, out));
  return out;
}

function allNodesOfIr(root: Node): Node[] {
  const out: Node[] = [];
  const walk = (n: Node) => {
    out.push(n);
    n.children.forEach(walk);
  };
  walk(root);
  return out;
}

function allNodeIds(ir: ProjectIr): Set<string> {
  const ids = new Set<string>();
  for (const page of ir.pages) collectSubtree(page.root, []).forEach((id) => ids.add(id));
  return ids;
}

function allNodes(ir: ProjectIr): Map<string, Node> {
  const map = new Map<string, Node>();
  const walk = (n: Node) => {
    map.set(n.id, n);
    n.children.forEach(walk);
  };
  ir.pages.forEach((p) => walk(p.root));
  return map;
}

function err(code: string, message: string, commandIndex = 0): BusError {
  return new BusError({ kind: 'precondition', code, message, commandIndex });
}

function isHexColor(s: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(s);
}

function cleanupAfterRemoval(ir: ProjectIr, removed: Set<string>) {
  const removedWf = new Set(
    ir.logic.workflows
      .filter(
        (wf) =>
          (wf.sourceId && removed.has(wf.sourceId)) ||
          wf.steps.some(
            (st) => st.op === 'order.submit' && typeof st.params.formId === 'string' && removed.has(st.params.formId),
          ),
      )
      .map((wf) => wf.id),
  );
  ir.logic.workflows = ir.logic.workflows.filter((wf) => !removedWf.has(wf.id));
  for (const wf of ir.logic.workflows) {
    wf.steps = wf.steps.filter(
      (st) => !(st.op === 'order.submit' && typeof st.params.formId === 'string' && removed.has(st.params.formId)),
    );
  }
  const strip = (n: Node) => {
    for (const key of Object.keys(n.events)) {
      if (removedWf.has(n.events[key])) delete n.events[key];
    }
    n.children.forEach(strip);
  };
  ir.pages.forEach((p) => strip(p.root));
  ir.logic.validations = ir.logic.validations.filter((r) => !removed.has(r.fieldId));
}

function assignCloneId(base: string, taken: Set<string>): string {
  let candidate = `${base}_copy`;
  let n = 2;
  while (taken.has(candidate)) {
    candidate = `${base}_copy${n}`;
    n += 1;
  }
  taken.add(candidate);
  return candidate;
}

function applyCommand(ir: ProjectIr, cmd: Command): void {
  switch (cmd.type) {
    case 'pageCreate': {
      if (ir.pages.some((p) => p.id === cmd.page.id)) {
        throw err('page.duplicateId', `صفحه‌ای با شناسه‌ی «${cmd.page.id}» از قبل هست`);
      }
      if (ir.pages.some((p) => p.route === cmd.page.route)) {
        throw err('page.duplicateRoute', `مسیر «${cmd.page.route}» قبلاً استفاده شده است`);
      }
      const existing = allNodeIds(ir);
      const dup = collectSubtree(cmd.page.root).find((id) => existing.has(id));
      if (dup) throw err('node.duplicateId', `شناسه‌ی جزء «${dup}» از قبل در پروژه هست`);
      ir.pages.push(clone(cmd.page));
      return;
    }
    case 'pageDelete': {
      const idx = ir.pages.findIndex((p) => p.id === cmd.pageId);
      if (idx < 0) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      if (ir.pages.length <= 1) throw err('page.lastPage', 'آخرین صفحه‌ی برنامه را نمی‌توان حذف کرد');
      if (ir.app.startPageId === cmd.pageId || ir.navigation.startPageId === cmd.pageId) {
        throw err('page.startPage', 'صفحه‌ی شروع را نمی‌توان حذف کرد');
      }
      if ([...ir.navigation.tabs, ...ir.navigation.drawer].some((t) => t.pageId === cmd.pageId)) {
        throw err('page.navigationReferenced', 'این صفحه در ناوبری استفاده می‌شود');
      }
      if (ir.logic.workflows.some((w) => w.steps.some((s) => s.op === 'navigate' && s.params.pageId === cmd.pageId))) {
        throw err('page.workflowReferenced', 'ورک‌فلو‌یی به این صفحه می‌رود');
      }
      const removed = new Set(collectSubtree(ir.pages[idx].root));
      ir.pages.splice(idx, 1);
      cleanupAfterRemoval(ir, removed);
      return;
    }
    case 'pageRename': {
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      if (cmd.title == null && cmd.titleKey == null) {
        throw err('page.nothingToRename', 'عنوان یا کلید عنوان لازم است');
      }
      if (cmd.title != null) {
        if (!cmd.title.trim()) throw err('page.emptyTitle', 'عنوان صفحه خالی است');
        page.title = cmd.title.trim();
      }
      if (cmd.titleKey != null) page.titleKey = cmd.titleKey;
      return;
    }
    case 'pageReorder': {
      const idx = ir.pages.findIndex((p) => p.id === cmd.pageId);
      if (idx < 0) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      const [page] = ir.pages.splice(idx, 1);
      ir.pages.splice(Math.min(cmd.toIndex, ir.pages.length), 0, page);
      return;
    }
    case 'componentAdd': {
      if (!cmd.node.id.trim()) throw err('node.emptyId', 'شناسه‌ی جزء خالی است');
      const existing = allNodeIds(ir);
      const dup = collectSubtree(cmd.node).find((id) => existing.has(id));
      if (dup) throw err('node.duplicateId', `شناسه‌ی جزء «${dup}» از قبل در پروژه هست`);
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      const parent = findNode(page.root, cmd.parentId);
      if (!parent) throw err('node.parentNotFound', 'جزء والد پیدا نشد');
      if (!isNodeContainer(parent.type)) throw err('node.parentNotContainer', 'فقط ظرف‌ها فرزند می‌پذیرند');
      if (['List', 'Grid'].includes(parent.type) && parent.children.length > 0) {
        throw err('node.listTemplateFull', 'فهرست یا گرید فقط یک قالب ردیف می‌پذیرد');
      }
      const at = Math.min(cmd.index ?? parent.children.length, parent.children.length);
      parent.children.splice(at, 0, clone(cmd.node));
      return;
    }
    case 'componentRemove': {
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      if (page.root.id === cmd.nodeId) throw err('node.root', 'ریشه‌ی صفحه را نمی‌توان حذف کرد');
      const target = findNode(page.root, cmd.nodeId);
      if (!target) throw err('node.notFound', `جزء «${cmd.nodeId}» پیدا نشد`);
      const removed = new Set(collectSubtree(target));
      removeNode(page.root, cmd.nodeId);
      cleanupAfterRemoval(ir, removed);
      return;
    }
    case 'componentMove': {
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      if (page.root.id === cmd.nodeId) throw err('node.root', 'ریشه‌ی صفحه را نمی‌توان جابه‌جا کرد');
      const target = findNode(page.root, cmd.nodeId);
      if (!target) throw err('node.notFound', `جزء «${cmd.nodeId}» پیدا نشد`);
      if (collectSubtree(target).includes(cmd.newParentId)) {
        throw err('node.moveIntoSelf', 'جزء را نمی‌توان داخل خودش برد');
      }
      const newParent = findNode(page.root, cmd.newParentId);
      if (!newParent) throw err('node.parentNotFound', 'والد مقصد پیدا نشد');
      if (!isNodeContainer(newParent.type)) throw err('node.parentNotContainer', 'والد مقصد باید ظرف باشد');
      const moved = removeNode(page.root, cmd.nodeId);
      if (!moved) throw err('node.notFound', 'جزء پیدا نشد');
      const dest = findNode(page.root, cmd.newParentId);
      if (!dest) throw err('node.parentNotFound', 'والد مقصد پیدا نشد');
      if (['List', 'Grid'].includes(dest.type) && dest.children.length > 0) {
        throw err('node.listTemplateFull', 'فهرست یا گرید فقط یک قالب ردیف می‌پذیرد');
      }
      const at = Math.min(cmd.index ?? dest.children.length, dest.children.length);
      dest.children.splice(at, 0, moved);
      return;
    }
    case 'componentDuplicate': {
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      if (page.root.id === cmd.nodeId) throw err('node.root', 'ریشه‌ی صفحه را نمی‌توان تکثیر کرد');
      const original = findNode(page.root, cmd.nodeId);
      if (!original) throw err('node.notFound', `جزء «${cmd.nodeId}» پیدا نشد`);
      const takenNodes = allNodeIds(ir);
      const idMap = new Map<string, string>();
      const assignIds = (node: Node) => {
        idMap.set(node.id, assignCloneId(node.id, takenNodes));
        node.children.forEach(assignIds);
      };
      assignIds(original);
      const takenWf = new Set(ir.logic.workflows.map((w) => w.id));
      const wfMap = new Map<string, string>();
      const nodesInTree: Node[] = [];
      const gather = (node: Node) => {
        nodesInTree.push(node);
        node.children.forEach(gather);
      };
      gather(original);
      for (const n of nodesInTree) {
        for (const wfId of Object.values(n.events)) {
          if (!wfMap.has(wfId)) wfMap.set(wfId, assignCloneId(wfId, takenWf));
        }
        if (n.type === 'Form' && typeof n.props.submitWorkflowId === 'string') {
          const wfId = n.props.submitWorkflowId;
          if (!wfMap.has(wfId)) wfMap.set(wfId, assignCloneId(wfId, takenWf));
        }
      }
      const cloneNodeRec = (n: Node): Node => ({
        id: idMap.get(n.id) ?? n.id,
        type: n.type,
        name: n.name ?? null,
        props: clone(n.props),
        events: Object.fromEntries(
          Object.entries(n.events).map(([ev, wf]) => [ev, wfMap.get(wf) ?? wf]),
        ),
        children: n.children.map(cloneNodeRec),
      });
      const cloned = cloneNodeRec(original);
      const remapForm = (n: Node) => {
        if (n.type === 'Form' && typeof n.props.submitWorkflowId === 'string') {
          n.props.submitWorkflowId = wfMap.get(n.props.submitWorkflowId) ?? n.props.submitWorkflowId;
        }
        n.children.forEach(remapForm);
      };
      remapForm(cloned);
      const newWorkflows = [];
      for (const [oldId, newId] of wfMap) {
        const wf = ir.logic.workflows.find((w) => w.id === oldId);
        if (!wf) continue;
        const copy = clone(wf);
        copy.id = newId;
        copy.sourceId = wf.sourceId ? (idMap.get(wf.sourceId) ?? wf.sourceId) : null;
        copy.steps = copy.steps.map((st) => {
          if (typeof st.params.formId === 'string' && idMap.has(st.params.formId)) {
            st.params.formId = idMap.get(st.params.formId)!;
          }
          return st;
        });
        newWorkflows.push(copy);
      }
      const newRules: ValidationRule[] = [];
      const takenRules = new Set(ir.logic.validations.map((r) => r.id));
      for (const rule of ir.logic.validations) {
        const mapped = idMap.get(rule.fieldId);
        if (!mapped) continue;
        const copy = clone(rule);
        copy.id = assignCloneId(rule.id, takenRules);
        copy.fieldId = mapped;
        newRules.push(copy);
      }
      const parentId = findParentId(page.root, cmd.nodeId);
      if (!parentId) throw err('node.parentNotFound', 'والد جزء پیدا نشد');
      const parent = findNode(page.root, parentId);
      if (!parent) throw err('node.parentNotFound', 'والد جزء پیدا نشد');
      const pos = parent.children.findIndex((c) => c.id === cmd.nodeId);
      parent.children.splice(pos + 1, 0, cloned);
      ir.logic.workflows.push(...newWorkflows);
      ir.logic.validations.push(...newRules);
      return;
    }
    case 'componentPropSet': {
      if (!cmd.key.trim()) throw err('prop.emptyKey', 'نام ویژگی خالی است');
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      const node = findNode(page.root, cmd.nodeId);
      if (!node) throw err('node.notFound', `جزء «${cmd.nodeId}» پیدا نشد`);
      node.props[cmd.key] = clone(cmd.value);
      return;
    }
    case 'componentPropRemove': {
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      const node = findNode(page.root, cmd.nodeId);
      if (!node) throw err('node.notFound', `جزء «${cmd.nodeId}» پیدا نشد`);
      if (!(cmd.key in node.props)) throw err('prop.notFound', `ویژگی «${cmd.key}» روی این جزء نیست`);
      delete node.props[cmd.key];
      return;
    }
    case 'behaviorSet': {
      if (!['tap', 'rowTap'].includes(cmd.event)) throw err('event.unknown', 'رویداد پشتیبانی نمی‌شود');
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('page.notFound', `صفحه‌ی «${cmd.pageId}» پیدا نشد`);
      const node = findNode(page.root, cmd.nodeId);
      if (!node) throw err('node.notFound', `جزء «${cmd.nodeId}» پیدا نشد`);
      if (cmd.event === 'rowTap' && !['List', 'Grid'].includes(node.type)) {
        throw err('event.rowTapKind', 'رویداد rowTap فقط روی فهرست یا گرید مجاز است');
      }
      if ((node.type === 'List' || node.type === 'Grid') && cmd.event === 'tap') {
        throw err('event.tapKind', 'برای فهرست و گرید از رفتار ردیف استفاده کن');
      }
      const oldWfId = node.events[cmd.event];
      let removedOld = false;
      let newWfId: string | null = null;
      if (!cmd.action) {
        delete node.events[cmd.event];
      } else {
        const action: BehaviorAction = cmd.action;
        let title: string;
        let steps: { op: string; params: Record<string, Json> }[];
        if (action.type === 'navigate') {
          const target = ir.pages.find((p) => p.id === action.pageId);
          if (!target) throw err('behavior.pageBroken', 'صفحه‌ی مقصد رفتار پیدا نشد');
          title = `رفتن به صفحه‌ی «${target.title}»`;
          steps = [{ op: 'navigate', params: { pageId: action.pageId } }];
        } else if (action.type === 'addToCart') {
          const params: Record<string, Json> = {};
          if (action.productId) params.productId = action.productId;
          title = 'افزودن به سبد';
          steps = [{ op: 'cart.add', params }];
        } else {
          const target = ir.pages.find((p) => p.id === action.pageId);
          if (!target) throw err('behavior.pageBroken', 'صفحه‌ی مقصد رفتار پیدا نشد');
          title = `انتخاب کالا و رفتن به «${target.title}»`;
          steps = [
            { op: 'selectProduct', params: { productId: '$row' } },
            { op: 'navigate', params: { pageId: action.pageId } },
          ];
        }
        const oldWf = oldWfId ? ir.logic.workflows.find((w) => w.id === oldWfId) : undefined;
        const reusable = !!oldWf && oldWf.sourceId === cmd.nodeId && oldWf.trigger === cmd.event;
        let wfId: string;
        if (reusable && oldWfId) {
          wfId = oldWfId;
          oldWf.title = title;
          oldWf.steps = steps;
        } else {
          const base = `wf_${cmd.nodeId}_${cmd.event.toLowerCase()}`;
          const existing = new Set(ir.logic.workflows.map((w) => w.id));
          let candidate = base;
          let n = 2;
          while (existing.has(candidate)) {
            candidate = `${base}${n}`;
            n += 1;
          }
          wfId = candidate;
          ir.logic.workflows.push({
            id: wfId,
            title,
            trigger: cmd.event,
            sourceId: cmd.nodeId,
            steps,
          });
          if (oldWfId) removedOld = true;
        }
        node.events[cmd.event] = wfId;
        newWfId = wfId;
      }
      if (oldWfId && (removedOld || newWfId !== oldWfId)) {
        let stillUsed = false;
        for (const p of ir.pages) {
          const nodes = allNodesOfIr(p.root);
          for (const n of nodes) {
            for (const [ev, v] of Object.entries(n.events)) {
              if (n.id === cmd.nodeId && ev === cmd.event) continue;
              if (v === oldWfId) stillUsed = true;
            }
          }
        }
        if (!stillUsed) {
          ir.logic.workflows = ir.logic.workflows.filter((w) => w.id !== oldWfId);
          for (const p of ir.pages) {
            for (const n of allNodesOfIr(p.root)) {
              for (const [ev, v] of Object.entries(n.events)) {
                if (v === oldWfId) delete n.events[ev];
              }
            }
          }
        }
      }
      return;
    }
    case 'navigationSettingsSet': {
      if (cmd.notFoundPageId === undefined && cmd.transition === undefined) {
        throw err('nav.nothingToSet', 'هیچ تنظیمی برای ناوبری داده نشده');
      }
      if (cmd.notFoundPageId !== undefined) {
        if (cmd.notFoundPageId && !ir.pages.some((p) => p.id === cmd.notFoundPageId)) {
          throw err('nav.notFoundBroken', 'صفحه‌ی پیدا‌نشده وجود ندارد');
        }
        if (cmd.notFoundPageId) ir.navigation.notFoundPageId = cmd.notFoundPageId;
        else delete ir.navigation.notFoundPageId;
      }
      if (cmd.transition !== undefined && cmd.transition !== null) {
        if (!['slide', 'fade', 'none'].includes(cmd.transition)) {
          throw err('nav.transition', 'نوع گذار ناوبری باید slide، fade یا none باشد');
        }
        ir.navigation.transition = cmd.transition;
      }
      return;
    }
    case 'deeplinkSet': {
      const link = cmd.deeplink;
      if (!link.id.trim() || !link.path.startsWith('/')) {
        throw err('deeplink.invalid', 'دیپ‌لینک به شناسه و مسیر شروع‌شونده با / نیاز دارد');
      }
      if (!ir.pages.some((p) => p.id === link.pageId)) {
        throw err('deeplink.pageBroken', 'صفحه‌ی دیپ‌لینک وجود ندارد');
      }
      const existing = ir.navigation.deeplinks.find((l) => l.id === link.id);
      if (existing && existing.path !== link.path) {
        throw err('deeplink.duplicateId', 'شناسه‌ی دیپ‌لینک تکراری است');
      }
      ir.navigation.deeplinks = ir.navigation.deeplinks.filter((l) => l.id !== link.id);
      ir.navigation.deeplinks.push({ ...link });
      return;
    }
    case 'deeplinkRemove': {
      const before = ir.navigation.deeplinks.length;
      ir.navigation.deeplinks = ir.navigation.deeplinks.filter((l) => l.id !== cmd.id);
      if (ir.navigation.deeplinks.length === before) {
        throw err('deeplink.notFound', 'دیپ‌لینک پیدا نشد');
      }
      return;
    }
    case 'navTabSet': {
      const tab = cmd.tab;
      if (!tab.id.trim() || !tab.labelKey.trim()) {
        throw err('nav.tabInvalid', 'آیتم ناوبری به شناسه و متن نیاز دارد');
      }
      if (!ir.pages.some((p) => p.id === tab.pageId)) {
        throw err('nav.pageBroken', 'صفحه‌ی آیتم ناوبری وجود ندارد');
      }
      const list = cmd.kind === 'tabs' ? ir.navigation.tabs : cmd.kind === 'drawer' ? ir.navigation.drawer : null;
      if (!list) throw err('nav.kind', 'نوع ناوبری باید tabs یا drawer باشد');
      const idx = list.findIndex((t) => t.id === tab.id);
      if (idx >= 0) list[idx] = { ...tab };
      else list.push({ ...tab });
      return;
    }
    case 'navTabRemove': {
      const list = cmd.kind === 'tabs' ? ir.navigation.tabs : cmd.kind === 'drawer' ? ir.navigation.drawer : null;
      if (!list) throw err('nav.kind', 'نوع ناوبری باید tabs یا drawer باشد');
      const before = list.length;
      const next = list.filter((t) => t.id !== cmd.id);
      if (next.length === before) throw err('nav.tabNotFound', 'آیتم ناوبری پیدا نشد');
      if (cmd.kind === 'tabs') ir.navigation.tabs = next;
      else ir.navigation.drawer = next;
      return;
    }
    case 'stateVarSet': {
      const st = cmd.stateVar;
      if (!st.id.trim() || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(st.name)) {
        throw err('state.invalid', 'نام یا شناسه‌ی استیت معتبر نیست');
      }
      if (!['string', 'number', 'bool', 'list', 'object'].includes(st.kind)) {
        throw err('state.kind', 'نوع استیت پشتیبانی نمی‌شود');
      }
      const list = cmd.scope === 'app' ? ir.logic.appState : cmd.scope === 'page' ? ir.pages.find((p) => p.id === cmd.pageId)?.state : undefined;
      if (!list) throw err('state.scope', 'صفحه‌ی استیت پیدا نشد');
      if (cmd.scope === 'page' && list.some((s) => s.name === st.name && s.id !== st.id)) {
        throw err('state.duplicate', 'این نام استیت قبلاً روی همین صفحه هست');
      }
      if (cmd.scope === 'app' && ir.logic.appState.some((s) => s.name === st.name && s.id !== st.id)) {
        throw err('state.duplicate', 'این نام استیت قبلاً در برنامه هست');
      }
      const idx = list.findIndex((s) => s.id === st.id);
      if (idx >= 0) list[idx] = { ...st };
      else list.push({ ...st });
      return;
    }
    case 'stateVarRemove': {
      if (cmd.scope === 'app') {
        const before = ir.logic.appState.length;
        ir.logic.appState = ir.logic.appState.filter((s) => s.name !== cmd.name);
        if (ir.logic.appState.length === before) throw err('state.notFound', 'استیت پیدا نشد');
        return;
      }
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      if (!page) throw err('state.scope', 'صفحه‌ی استیت پیدا نشد');
      const before = page.state.length;
      page.state = page.state.filter((s) => s.name !== cmd.name);
      if (page.state.length === before) throw err('state.notFound', 'استیت پیدا نشد');
      return;
    }
    case 'validationSet': {
      const r = cmd.rule;
      if (!r.id.trim() || !r.message.trim()) throw err('validation.invalid', 'قانون اعتبارسنجی به شناسه و پیام نیاز دارد');
      if (!ir.logic.validations.some((v) => v.id === r.id)) {
        const owner = ir.pages.some((p) => findNode(p.root, r.fieldId));
        if (!owner) throw err('validation.fieldBroken', 'فیلد قانون اعتبارسنجی پیدا نشد');
      }
      const idx = ir.logic.validations.findIndex((v) => v.id === r.id);
      if (idx >= 0) ir.logic.validations[idx] = { ...r };
      else ir.logic.validations.push({ ...r });
      return;
    }
    case 'validationRemove': {
      const before = ir.logic.validations.length;
      ir.logic.validations = ir.logic.validations.filter((v) => v.id !== cmd.id);
      if (ir.logic.validations.length === before) throw err('validation.notFound', 'قانون اعتبارسنجی پیدا نشد');
      return;
    }
    case 'workflowSet': {
      const wf = cmd.workflow;
      if (!wf.id.trim() || !wf.title.trim() || !Array.isArray(wf.steps)) {
        throw err('workflow.invalid', 'ورک‌فلو به شناسه، عنوان و مرحله نیاز دارد');
      }
      if (!['tap', 'rowTap', 'submit', 'init', 'appStart', 'timer'].includes(wf.trigger)) {
        throw err('workflow.trigger', 'نوع رویداد ورک‌فلو شناخته نشد');
      }
      if (wf.trigger === 'tap' || wf.trigger === 'rowTap') {
        if (!wf.sourceId) throw err('workflow.sourceMissing', 'ورک‌فلو‌ی لمسی به جزء منبع نیاز دارد');
        const page = ir.pages.find((p) => findNode(p.root, wf.sourceId!));
        if (!page) throw err('workflow.sourceBroken', 'جزء منبع ورک‌فلو پیدا نشد');
      }
      const idx = ir.logic.workflows.findIndex((w) => w.id === wf.id);
      const stored = { ...wf, steps: wf.steps.map((st) => ({ op: st.op, params: { ...st.params } })) };
      if (idx >= 0) ir.logic.workflows[idx] = stored;
      else ir.logic.workflows.push(stored);
      if (stored.sourceId && (stored.trigger === 'tap' || stored.trigger === 'rowTap')) {
        for (const page of ir.pages) {
          const srcNode = findNode(page.root, stored.sourceId);
          if (srcNode) {
            srcNode.events[stored.trigger] = stored.id;
            break;
          }
        }
      }
      return;
    }
    case 'workflowRemove': {
      if (!ir.logic.workflows.some((w) => w.id === cmd.id)) throw err('workflow.notFound', 'ورک‌فلو پیدا نشد');
      const usedByForm = ir.pages.some((p) => {
        let used = false;
        const walk = (n: Node) => {
          if (n.type === 'Form' && n.props.submitWorkflowId === cmd.id) used = true;
          n.children.forEach(walk);
        };
        walk(p.root);
        return used;
      });
      const usedByCall = ir.logic.workflows.some(
        (w) => w.id !== cmd.id && w.steps.some((st) => st.op === 'workflow.call' && st.params.workflowId === cmd.id),
      );
      if (usedByForm || usedByCall) {
        throw err('workflow.referenced', 'این ورک‌فلو به فرم یا ورک‌فلوی دیگری وصل است؛ اول اتصالش را عوض کن');
      }
      for (const page of ir.pages) {
        const strip = (n: Node) => {
          for (const ev of Object.keys(n.events)) if (n.events[ev] === cmd.id) delete n.events[ev];
          n.children.forEach(strip);
        };
        strip(page.root);
      }
      ir.logic.workflows = ir.logic.workflows.filter((w) => w.id !== cmd.id);
      return;
    }
    case 'eventSet': {
      if (!['tap', 'rowTap'].includes(cmd.event)) throw err('event.unknown', 'نوع رویداد پشتیبانی نمی‌شود');
      const page = ir.pages.find((p) => p.id === cmd.pageId);
      const node = page ? findNode(page.root, cmd.nodeId) : null;
      if (!node) throw err('event.nodeBroken', 'جزء رویداد پیدا نشد');
      if (cmd.event === 'rowTap' && !['List', 'Grid'].includes(node.type)) throw err('event.rowTapKind', 'رویداد rowTap فقط روی فهرست یا گرید مجاز است');
      if (cmd.workflowId === null) {
        delete node.events[cmd.event];
        return;
      }
      const wf = ir.logic.workflows.find((w) => w.id === cmd.workflowId);
      if (!wf) throw err('event.workflowBroken', 'ورک‌فلو‌ی رویداد پیدا نشد');
      if (wf.trigger !== cmd.event) throw err('event.triggerMismatch', 'ورک‌فلو برای رویداد دیگری ساخته شده');
      if (wf.sourceId && wf.sourceId !== node.id) throw err('event.sourceMismatch', 'ورک‌فلو به جزء دیگری وصل است');
      node.events[cmd.event] = cmd.workflowId;
      return;
    }
    case 'tableSet': {
      const t = cmd.table;
      if (!t.id.trim() || !t.name.trim()) throw err('table.invalid', 'جدول به شناسه و نام نیاز دارد');
      if (!t.columns.some((c) => c.name === 'id')) throw err('table.idColumn', 'هر جدول به ستون id نیاز دارد');
      const idx = ir.data.tables.findIndex((x) => x.id === t.id);
      if (idx >= 0) ir.data.tables[idx] = JSON.parse(JSON.stringify(t));
      else ir.data.tables.push(JSON.parse(JSON.stringify(t)));
      return;
    }
    case 'tableRemove': {
      if (!ir.data.tables.some((t) => t.id === cmd.id)) throw err('table.notFound', 'جدول پیدا نشد');
      ir.data.tables = ir.data.tables.filter((t) => t.id !== cmd.id);
      return;
    }
    case 'tableRowSet': {
      const table = ir.data.tables.find((t) => t.id === cmd.tableId);
      if (!table) throw err('table.notFound', 'جدول پیدا نشد');
      if (typeof cmd.row.id !== 'string' || !cmd.row.id) throw err('row.id', 'ردیف به شناسه نیاز دارد');
      const idx = table.rows.findIndex((r) => r.id === cmd.row.id);
      if (idx >= 0) table.rows[idx] = { ...cmd.row };
      else table.rows.push({ ...cmd.row });
      return;
    }
    case 'tableRowRemove': {
      const table = ir.data.tables.find((t) => t.id === cmd.tableId);
      if (!table) throw err('table.notFound', 'جدول پیدا نشد');
      const before = table.rows.length;
      table.rows = table.rows.filter((r) => r.id !== cmd.rowId);
      if (table.rows.length === before) throw err('row.notFound', 'ردیف پیدا نشد');
      return;
    }
    case 'tableMigrationSet': {
      const table = ir.data.tables.find((t) => t.id === cmd.tableId);
      if (!table) throw err('table.notFound', 'جدول پیدا نشد');
      if (!Number.isInteger(cmd.version) || cmd.version <= table.migration.version) {
        throw err('migration.version', 'نسخه‌ی مهاجرت باید از نسخه‌ی فعلی بزرگ‌تر باشد');
      }
      if (!cmd.steps.length || cmd.steps.some((s) => !s.trim())) throw err('migration.steps', 'مهاجرت به مرحله‌ی غیرخالی نیاز دارد');
      table.migration = { version: cmd.version, steps: [...table.migration.steps, ...cmd.steps] };
      return;
    }
    case 'apiConnectorSet': {
      const c = cmd.connector;
      if (!c.id.trim() || !c.name.trim()) throw err('api.invalid', 'کانکتور به شناسه و نام نیاز دارد');
      if (!/^https?:\/\//.test(c.baseUrl)) throw err('api.baseUrl', 'آدرس پایه باید با http یا https شروع شود');
      if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(c.method)) throw err('api.method', 'متد درخواست پشتیبانی نمی‌شود');
      if (c.vaultKey && !/^[A-Za-z0-9_-]{1,64}$/.test(c.vaultKey)) throw err('api.vaultKey', 'نام گاوصندوق توکن معتبر نیست');
      ir.api ??= { connectors: [] };
      const idx = ir.api.connectors.findIndex((x) => x.id === c.id);
      const stored = JSON.parse(JSON.stringify(c));
      if (idx >= 0) ir.api.connectors[idx] = stored;
      else ir.api.connectors.push(stored);
      return;
    }
    case 'apiConnectorRemove': {
      if (!ir.api?.connectors.some((c) => c.id === cmd.id)) throw err('api.notFound', 'کانکتور پیدا نشد');
      ir.api.connectors = ir.api.connectors.filter((c) => c.id !== cmd.id);
      return;
    }
    case 'authSet': {
      const a = cmd.auth;
      if (!Array.isArray(a.methods) || a.methods.length === 0) throw err('auth.methods', 'ورود به دست‌کم یک روش نیاز دارد');
      if (a.methods.some((m) => !['phone', 'email', 'guest'].includes(m))) throw err('auth.method', 'روش ورود پشتیبانی نمی‌شود');
      if (new Set(a.methods).size !== a.methods.length) throw err('auth.method', 'روش ورود تکراری است');
      if (!Number.isInteger(a.sessionTtlMins) || a.sessionTtlMins < 5 || a.sessionTtlMins > 10080) throw err('auth.ttl', 'مدت نشست باید بین ۵ دقیقه تا یک هفته باشد');
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(a.userIdColumn)) throw err('auth.column', 'نام ستون کاربر معتبر نیست');
      ir.auth = JSON.parse(JSON.stringify(a));
      return;
    }
    case 'nativeCapabilitySet': {
      const cap = cmd.capability;
      if (!cap.id.trim() || !cap.kind.trim()) throw err('native.invalid', 'قابلیت نیتیو به شناسه و نوع نیاز دارد');
      if (!cap.reason.trim()) throw err('native.reason', 'قابلیت به دلیل انسانی نیاز دارد');
      const idx = ir.native.capabilities.findIndex((c) => c.id === cap.id);
      if (idx >= 0) ir.native.capabilities[idx] = JSON.parse(JSON.stringify(cap));
      else ir.native.capabilities.push(JSON.parse(JSON.stringify(cap)));
      return;
    }
    case 'nativeCapabilityRemove': {
      if (!ir.native.capabilities.some((c) => c.id === cmd.id)) throw err('native.notFound', 'قابلیت پیدا نشد');
      ir.native.capabilities = ir.native.capabilities.filter((c) => c.id !== cmd.id);
      return;
    }
    case 'localeSet': {
      if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(cmd.code)) throw err('locale.code', 'کد زبان معتبر نیست');
      if (!['rtl', 'ltr'].includes(cmd.dir)) throw err('locale.dir', 'جهت زبان باید rtl یا ltr باشد');
      if (!cmd.name.trim()) throw err('locale.name', 'نام زبان خالی است');
      const idx = ir.i18n.locales.findIndex((l) => l.code === cmd.code);
      if (idx >= 0) ir.i18n.locales[idx] = { code: cmd.code, name: cmd.name.trim(), dir: cmd.dir };
      else ir.i18n.locales.push({ code: cmd.code, name: cmd.name.trim(), dir: cmd.dir });
      if (!ir.i18n.strings[cmd.code]) {
        ir.i18n.strings[cmd.code] = { ...(ir.i18n.strings[ir.i18n.defaultLocale] ?? {}) };
      }
      return;
    }
    case 'localeRemove': {
      if (cmd.code === ir.i18n.defaultLocale) throw err('locale.default', 'زبان پیش‌فرض را نمی‌شود حذف کرد');
      if (!ir.i18n.locales.some((l) => l.code === cmd.code)) throw err('locale.notFound', 'زبان پیدا نشد');
      ir.i18n.locales = ir.i18n.locales.filter((l) => l.code !== cmd.code);
      delete ir.i18n.strings[cmd.code];
      return;
    }
    case 'customCodeSet': {
      ir.custom ??= { files: [], components: [] };
      const file = JSON.parse(JSON.stringify(cmd.file)) as typeof cmd.file;
      const errors = validateCustomFile(file);
      if (errors.length) throw err('custom.invalid', errors[0]);
      if (ir.custom.files.some((f) => f.id !== file.id && f.fileName.toLowerCase() === file.fileName.toLowerCase())) {
        throw err('custom.duplicateFileName', 'نام فایل سفارشی از قبل استفاده شده است');
      }
      const idx = ir.custom.files.findIndex((f) => f.id === file.id);
      if (idx >= 0) ir.custom.files[idx] = file;
      else ir.custom.files.push(file);
      return;
    }
    case 'customCodeRemove': {
      if (!ir.custom?.files.some((f) => f.id === cmd.id)) throw err('custom.notFound', 'فایل سفارشی پیدا نشد');
      ir.custom.files = ir.custom.files.filter((f) => f.id !== cmd.id);
      ir.custom.components = ir.custom.components.filter((c) => c.fileId !== cmd.id);
      return;
    }
    case 'customComponentSet': {
      ir.custom ??= { files: [], components: [] };
      const comp = JSON.parse(JSON.stringify(cmd.component)) as typeof cmd.component;
      const errors = validateCustomComponent(comp, ir);
      if (errors.length) throw err('custom.component', errors[0]);
      if (ir.custom.components.some((c) => c.id !== comp.id && c.composable === comp.composable)) {
        throw err('custom.duplicateComposable', 'نام تابع Compose از قبل برای جزء دیگری استفاده شده');
      }
      const idx = ir.custom.components.findIndex((c) => c.id === comp.id);
      if (idx >= 0) ir.custom.components[idx] = comp;
      else ir.custom.components.push(comp);
      return;
    }
    case 'customComponentRemove': {
      if (!ir.custom?.components.some((c) => c.id === cmd.id)) throw err('custom.componentNotFound', 'جزء سفارشی پیدا نشد');
      ir.custom.components = ir.custom.components.filter((c) => c.id !== cmd.id);
      return;
    }
    case 'pluginInstall': {
      const errors = validatePluginInstance(cmd.plugin);
      if (errors.length) throw err('plugin.invalid', errors[0]);
      ir.plugins ??= [];
      if (ir.plugins.some((p) => p.id === cmd.plugin.id)) throw err('plugin.alreadyInstalled', 'این افزونه از قبل نصب است');
      ir.plugins.push(JSON.parse(JSON.stringify(cmd.plugin)));
      return;
    }
    case 'pluginUpdate': {
      const errors = validatePluginInstance(cmd.plugin);
      if (errors.length) throw err('plugin.invalid', errors[0]);
      const idx = ir.plugins?.findIndex((p) => p.id === cmd.plugin.id) ?? -1;
      if (idx < 0) throw err('plugin.notInstalled', 'این افزونه نصب نیست');
      ir.plugins![idx] = JSON.parse(JSON.stringify(cmd.plugin));
      return;
    }
    case 'pluginRemove': {
      if (!ir.plugins?.some((p) => p.id === cmd.id)) throw err('plugin.notFound', 'افزونه پیدا نشد');
      ir.plugins = ir.plugins.filter((p) => p.id !== cmd.id);
      return;
    }
    case 'pluginSettingSet': {
      const plugin = ir.plugins?.find((p) => p.id === cmd.id);
      if (!plugin) throw err('plugin.notFound', 'افزونه پیدا نشد');
      const manifest = pluginManifest(plugin.id);
      if (!manifest) throw err('plugin.unknown', 'افزونه شناخته نشد');
      if (!manifest.settings.some((s) => s.key === cmd.key)) throw err('plugin.settingUnknown', 'این تنظیم در اعلام افزونه نیست');
      const next = { ...plugin.settings, [cmd.key]: cmd.value };
      const errors = validatePluginSettings(manifest, next);
      if (errors.length) throw err('plugin.settingInvalid', errors[0]);
      plugin.settings = next;
      return;
    }
    case 'projectReplace': {
      const issues = validateIr(cmd.ir);
      if (issues.length) throw err('project.invalidIr', issues[0].message);
      replaceIr(ir, clone(cmd.ir));
      return;
    }
    case 'templateApply': {
      if (cmd.template !== 'shop') {
        throw err('template.unknown', `قالب «${cmd.template}» شناخته‌شده نیست`);
      }
      const next = clone(shopTemplateJson) as unknown as ProjectIr;
      replaceIr(ir, next);
      return;
    }
    case 'textSet': {
      if (!cmd.key.trim()) throw err('text.emptyKey', 'کلید متن خالی است');
      if (!cmd.value.trim()) throw err('text.emptyValue', 'متن نمی‌تواند خالی باشد');
      const locale = cmd.locale ?? ir.i18n.defaultLocale;
      if (!ir.i18n.locales.some((l) => l.code === locale)) {
        throw err('text.localeMissing', 'زبان انتخاب‌شده وجود ندارد');
      }
      ir.i18n.strings[locale] ??= {};
      ir.i18n.strings[locale][cmd.key] = cmd.value;
      return;
    }
    case 'themeTokenSet': {
      if (!COLOR_TOKENS.includes(cmd.token)) throw err('theme.unknownToken', 'توکن رنگ شناخته‌شده نیست');
      if (!isHexColor(cmd.value)) throw err('theme.invalidColor', 'رنگ باید کد هگز شش‌رقمی باشد');
      const mode = cmd.mode ?? null;
      if (mode === null || mode === 'both') {
        ir.theme.colors.light[cmd.token] = cmd.value;
        ir.theme.colors.dark[cmd.token] = cmd.value;
      } else if (mode === 'light') ir.theme.colors.light[cmd.token] = cmd.value;
      else if (mode === 'dark') ir.theme.colors.dark[cmd.token] = cmd.value;
      else throw err('theme.modeInvalid', 'حالت رنگ باید light، dark یا both باشد');
      return;
    }
    case 'themeFontSet': {
      const family = cmd.fontFamily.trim();
      if (!family || !/^[A-Za-z0-9 -]{2,40}$/.test(family)) throw err('theme.font', 'نام فونت معتبر نیست');
      ir.theme.fontFamily = family;
      return;
    }
    case 'themeModeSet': {
      if (!['light', 'dark', 'system'].includes(cmd.mode)) throw err('theme.modeInvalid', 'حالت تم معتبر نیست');
      ir.theme.mode = cmd.mode;
      return;
    }
    case 'appSettingsSet': {
      if (cmd.nameFa == null && cmd.nameEn == null && cmd.versionName == null) {
        throw err('app.nothingToSet', 'هیچ تنظیمی برای تغییر داده نشده');
      }
      if (cmd.nameFa != null) {
        if (!cmd.nameFa.trim()) throw err('app.emptyNameFa', 'نام فارسی خالی است');
        ir.app.nameFa = cmd.nameFa.trim();
      }
      if (cmd.nameEn != null) {
        if (!cmd.nameEn.trim()) throw err('app.emptyNameEn', 'نام لاتین خالی است');
        ir.app.nameEn = cmd.nameEn.trim();
      }
      if (cmd.versionName != null) {
        if (!cmd.versionName.trim()) throw err('app.emptyVersion', 'نسخه خالی است');
        ir.app.versionName = cmd.versionName.trim();
      }
      return;
    }
  }
}

function displayValue(v: Json | undefined): string {
  if (v === undefined) return '';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}

const KIND_FA: Record<string, string> = {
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
};

function nodeLabel(node: Node): string {
  const kind = KIND_FA[node.type] ?? 'جزء';
  return node.name?.trim() ? `${node.name} (${kind})` : `${kind} ${node.id}`;
}

export function diffIr(before: ProjectIr, after: ProjectIr): DiffEntry[] {
  const out: DiffEntry[] = [];
  const push = (e: DiffEntry) => out.push(e);

  if (before.app.nameFa !== after.app.nameFa) {
    push({
      kind: 'changed',
      path: 'app.nameFa',
      title: 'نام فارسی برنامه',
      before: before.app.nameFa,
      after: after.app.nameFa,
    });
  }
  if (before.app.versionName !== after.app.versionName) {
    push({
      kind: 'changed',
      path: 'app.versionName',
      title: 'نسخه‌ی برنامه',
      before: before.app.versionName,
      after: after.app.versionName,
    });
  }
  if (before.theme.mode !== after.theme.mode) {
    push({ kind: 'changed', path: 'theme.mode', title: 'حالت تم', before: before.theme.mode, after: after.theme.mode });
  }
  for (const mode of ['light', 'dark'] as const) {
    const keys = new Set([...Object.keys(before.theme.colors[mode]), ...Object.keys(after.theme.colors[mode])]);
    for (const key of keys) {
      const b = before.theme.colors[mode][key];
      const a = after.theme.colors[mode][key];
      if (b !== a) {
        push({
          kind: !b ? 'added' : !a ? 'removed' : 'changed',
          path: `theme.colors.${mode}.${key}`,
          title: `رنگ «${key}» در تم ${mode === 'light' ? 'روشن' : 'تاریک'}`,
          before: b ?? null,
          after: a ?? null,
        });
      }
    }
  }

  const bPages = new Map(before.pages.map((p) => [p.id, p]));
  const aPages = new Map(after.pages.map((p) => [p.id, p]));
  for (const [id, p] of aPages) {
    if (!bPages.has(id)) push({ kind: 'added', path: `pages.${id}`, title: `صفحه‌ی «${p.title}» اضافه شد`, pageId: id, after: p.title });
  }
  for (const [id, p] of bPages) {
    if (!aPages.has(id)) push({ kind: 'removed', path: `pages.${id}`, title: `صفحه‌ی «${p.title}» حذف شد`, pageId: id, before: p.title });
  }
  for (const [id, p] of bPages) {
    const np = aPages.get(id);
    if (!np) continue;
    if (p.title !== np.title) {
      push({ kind: 'changed', path: `pages.${id}.title`, title: `عنوان صفحه‌ی «${np.title}»`, pageId: id, before: p.title, after: np.title });
    }
  }

  const bNodes = allNodes(before);
  const aNodes = allNodes(after);
  for (const [id, n] of aNodes) {
    if (!bNodes.has(id)) {
      push({ kind: 'added', path: `nodes.${id}`, title: `${nodeLabel(n)} اضافه شد`, nodeId: id, after: nodeLabel(n) });
    }
  }
  for (const [id, n] of bNodes) {
    if (!aNodes.has(id)) {
      push({ kind: 'removed', path: `nodes.${id}`, title: `${nodeLabel(n)} حذف شد`, nodeId: id, before: nodeLabel(n) });
    }
  }
  for (const [id, oldNode] of bNodes) {
    const newNode = aNodes.get(id);
    if (!newNode) continue;
    const keys = new Set([...Object.keys(oldNode.props), ...Object.keys(newNode.props)]);
    for (const key of keys) {
      const b = oldNode.props[key];
      const a = newNode.props[key];
      if (JSON.stringify(b) !== JSON.stringify(a)) {
        push({
          kind: b === undefined ? 'added' : a === undefined ? 'removed' : 'changed',
          path: `nodes.${id}.props.${key}`,
          title: `ویژگی «${key}» در ${nodeLabel(newNode)}`,
          nodeId: id,
          before: b === undefined ? null : displayValue(b),
          after: a === undefined ? null : displayValue(a),
        });
      }
    }
    const evKeys = new Set([...Object.keys(oldNode.events), ...Object.keys(newNode.events)]);
    for (const key of evKeys) {
      if (oldNode.events[key] !== newNode.events[key]) {
        push({
          kind: !oldNode.events[key] ? 'added' : !newNode.events[key] ? 'removed' : 'changed',
          path: `nodes.${id}.events.${key}`,
          title: `رفتار «${key}» در ${nodeLabel(newNode)}`,
          nodeId: id,
          before: oldNode.events[key] ?? null,
          after: newNode.events[key] ?? null,
        });
      }
    }
  }

  const positionMap = (ir: ProjectIr) => {
    const map = new Map<string, { parent: string; index: number }>();
    const walk = (node: Node) => {
      node.children.forEach((child, index) => {
        map.set(child.id, { parent: node.id, index });
        walk(child);
      });
    };
    ir.pages.forEach((p) => walk(p.root));
    return map;
  };
  const childrenOf = (ir: ProjectIr, parentId: string): string[] => {
    let found: string[] | null = null;
    const walk = (n: Node): string[] | null => {
      if (n.id === parentId) return n.children.map((c) => c.id);
      for (const c of n.children) {
        const r = walk(c);
        if (r) return r;
      }
      return null;
    };
    for (const p of ir.pages) {
      const r = walk(p.root);
      if (r) return r;
    }
    return found ?? [];
  };
  const bPos = positionMap(before);
  const aPos = positionMap(after);
  for (const [id, pos] of aPos) {
    const oldPos = bPos.get(id);
    if (oldPos && (oldPos.parent !== pos.parent || oldPos.index !== pos.index) && bNodes.has(id)) {
      const parentChanged = oldPos.parent !== pos.parent;
      let reorderOnly = false;
      if (!parentChanged) {
        const b = childrenOf(before, oldPos.parent).slice().sort();
        const a = childrenOf(after, pos.parent).slice().sort();
        reorderOnly = b.length === a.length && b.every((v, i) => v === a[i]);
      }
      if (parentChanged || reorderOnly) {
        push({
          kind: 'changed',
          path: `nodes.${id}.position`,
          title: 'جابه‌جایی جزء',
          nodeId: id,
          before: `${oldPos.parent}#${oldPos.index}`,
          after: `${pos.parent}#${pos.index}`,
        });
      }
    }
  }

  for (const locale of new Set([...Object.keys(before.i18n.strings), ...Object.keys(after.i18n.strings)])) {
    const bm = before.i18n.strings[locale] ?? {};
    const am = after.i18n.strings[locale] ?? {};
    for (const key of new Set([...Object.keys(bm), ...Object.keys(am)])) {
      if (bm[key] !== am[key]) {
        push({
          kind: !bm[key] ? 'added' : !am[key] ? 'removed' : 'changed',
          path: `i18n.strings.${locale}.${key}`,
          title: `متن «${key}» در زبان ${locale}`,
          before: bm[key] ?? null,
          after: am[key] ?? null,
        });
      }
    }
  }

  if (JSON.stringify(before.data) !== JSON.stringify(after.data)) {
    push({ kind: 'changed', path: 'data', title: 'داده‌ی برنامه' });
  }
  if (JSON.stringify(before.logic) !== JSON.stringify(after.logic)) {
    push({ kind: 'changed', path: 'logic', title: 'منطق برنامه' });
  }
  if (JSON.stringify(before.navigation) !== JSON.stringify(after.navigation)) {
    push({ kind: 'changed', path: 'navigation', title: 'ناوبری برنامه' });
  }
  if (JSON.stringify(before.api ?? null) !== JSON.stringify(after.api ?? null)) {
    push({ kind: 'changed', path: 'api', title: 'کانکتورهای API' });
  }
  if (JSON.stringify(before.auth ?? null) !== JSON.stringify(after.auth ?? null)) {
    push({ kind: 'changed', path: 'auth', title: 'احراز هویت' });
  }
  if (JSON.stringify(before.native) !== JSON.stringify(after.native)) {
    push({ kind: 'changed', path: 'native', title: 'قابلیت‌های نیتیو' });
  }
  if (JSON.stringify(before.assets ?? []) !== JSON.stringify(after.assets ?? [])) {
    push({ kind: 'changed', path: 'assets', title: 'دارایی‌ها' });
  }
  if (JSON.stringify(before.output) !== JSON.stringify(after.output)) {
    push({ kind: 'changed', path: 'output', title: 'تنظیمات خروجی' });
  }
  if (JSON.stringify(before.custom ?? null) !== JSON.stringify(after.custom ?? null)) {
    push({ kind: 'changed', path: 'custom', title: 'کد و جزء سفارشی Kotlin/Compose' });
  }
  if (JSON.stringify(before.plugins ?? null) !== JSON.stringify(after.plugins ?? null)) {
    push({ kind: 'changed', path: 'plugins', title: 'افزونه‌های نصب‌شده' });
  }
  return out;
}

function reverseDiff(diff: DiffEntry[]): DiffEntry[] {
  return diff.map((d) => ({
    ...d,
    kind: d.kind === 'added' ? 'removed' : d.kind === 'removed' ? 'added' : 'changed',
    before: d.after ?? null,
    after: d.before ?? null,
  }));
}

interface UndoEntry {
  transactionId: string;
  title: string;
  before: ProjectIr;
  after: ProjectIr;
  diff: DiffEntry[];
}

export class CommandBus {
  private ir: ProjectIr;
  private undoStack: UndoEntry[] = [];
  private redoStack: UndoEntry[] = [];
  private logs: LogEntry[] = [];
  private checkpoints: Checkpoint[] = [];
  private counter = 0;

  constructor(ir: ProjectIr) {
    const issues = validateIr(ir);
    if (issues.length) {
      throw new BusError({ kind: 'invalidIr', issues, message: 'IR معتبر نیست' });
    }
    this.ir = clone(ir);
  }

  get state(): ProjectIr {
    return this.ir;
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  get redoDepth(): number {
    return this.redoStack.length;
  }

  get log(): LogEntry[] {
    return this.logs;
  }

  get checkpointList(): Checkpoint[] {
    return this.checkpoints;
  }

  private nextId(prefix: string): string {
    this.counter += 1;
    return `${prefix}_${this.counter}`;
  }

  private pushLog(
    transactionId: string | null,
    actor: Actor,
    title: string,
    status: string,
    message: string,
    diff: DiffEntry[],
  ): LogEntry {
    const entry: LogEntry = {
      id: this.nextId('log'),
      transactionId,
      actor,
      title: safeTitle(title),
      status,
      message,
      diff,
      timestampMs: nowMs(),
    };
    this.logs.push(entry);
    return entry;
  }

  private confirmationReasons(tx: Transaction): string[] {
    const reasons: string[] = [];
    for (const cmd of tx.commands) {
      if (cmd.type === 'pageDelete') {
        const title = this.ir.pages.find((p) => p.id === cmd.pageId)?.title ?? cmd.pageId;
        reasons.push(`حذف صفحه‌ی «${title}» و همه‌ی اجزایش`);
      } else if (cmd.type === 'componentRemove') {
        const page = this.ir.pages.find((p) => p.id === cmd.pageId);
        const node = page ? findNode(page.root, cmd.nodeId) : null;
        if (node) {
          const count = collectSubtree(node).length;
          if (count > 5) reasons.push(`حذف گسترده‌ی ${count} جزء از «${nodeLabel(node)}»`);
          else reasons.push(`حذف «${nodeLabel(node)}» از صفحه‌ی «${cmd.pageId}»`);
        } else reasons.push(`حذف جزء «${cmd.nodeId}»`);
      } else if (cmd.type === 'templateApply') {
        reasons.push(
          `جایگزینی کل پروژه با قالب «${cmd.template === 'shop' ? 'فروشگاه کوچک' : cmd.template}»`,
        );
      } else if (cmd.type === 'projectReplace') {
        reasons.push(`جایگزینی کل پروژه با «${cmd.ir.app.nameFa}»`);
      } else if (cmd.type === 'pluginInstall') {
        reasons.push(`نصب افزونه‌ی «${cmd.plugin.id}» با دسترسی‌های اعلام‌شده`);
      } else if (cmd.type === 'pluginUpdate') {
        reasons.push(`به‌روزرسانی افزونه‌ی «${cmd.plugin.id}»`);
      } else if (cmd.type === 'pluginRemove') {
        reasons.push(`حذف افزونه‌ی «${cmd.id}»`);
      }
    }
    if (tx.commands.length > 8) {
      reasons.push(`تغییر گسترده با ${tx.commands.length} فرمان در یک تراکنش`);
    }
    return reasons;
  }

  private tryApply(commands: Command[]): { ir: ProjectIr; diff: DiffEntry[] } {
    const work = clone(this.ir);
    commands.forEach((cmd, index) => {
      try {
        applyCommand(work, cmd);
      } catch (e) {
        if (e instanceof BusError) {
          e.data.commandIndex = index;
          throw e;
        }
        throw e;
      }
      const issues = validateIr(work);
      if (issues.length) {
        throw new BusError({
          kind: 'invalidAfterCommand',
          commandIndex: index,
          issues,
          message: `پس از فرمان ${index + 1} IR نامعتبر شد`,
        });
      }
    });
    return { ir: work, diff: diffIr(this.ir, work) };
  }

  preview(tx: Transaction): PreviewResult {
    this.validateTransaction(tx);
    const reasons = this.confirmationReasons(tx);
    const { diff } = this.tryApply(tx.commands);
    return {
      diff,
      requiresConfirmation: reasons.length > 0,
      reasons,
      irFingerprint: fingerprintIr(this.ir),
    };
  }

  private validateTransaction(tx: Transaction) {
    if (!tx.title.trim()) {
      throw new BusError({ kind: 'invalidTransaction', message: 'عنوان انسانی تراکنش خالی است' });
    }
    if (!tx.commands.length) {
      throw new BusError({ kind: 'invalidTransaction', message: 'تراکنش خالی است' });
    }
  }

  applyTransaction(tx: Transaction, options: ExecuteOptions = {}): TransactionResult {
    try {
      this.validateTransaction(tx);
    } catch (e) {
      if (e instanceof BusError && e.data.kind === 'invalidTransaction') {
        this.pushLog(null, tx.actor, tx.title, 'rejected', e.message, []);
      }
      throw e;
    }
    const reasons = this.confirmationReasons(tx);
    if (reasons.length && !options.confirmed) {
      const { diff } = this.tryApply(tx.commands);
      throw new BusError({
        kind: 'confirmationRequired',
        title: safeTitle(tx.title),
        reasons,
        diff,
      });
    }
    let applied: { ir: ProjectIr; diff: DiffEntry[] };
    try {
      applied = this.tryApply(tx.commands);
    } catch (e) {
      if (e instanceof BusError) {
        this.pushLog(tx.id ?? null, tx.actor, tx.title, 'rejected', e.message, []);
      }
      throw e;
    }
    const { ir: newIr, diff } = applied;
    const transactionId = tx.id?.trim() ? tx.id : this.nextId('tx');
    let autoCheckpoint: Checkpoint | null = null;
    const isBroad = reasons.length > 0 || tx.commands.length > 5 || diff.length >= 8;
    if (tx.actor === 'agent' && isBroad) {
      autoCheckpoint = this.createCheckpoint(`قبل از «${safeTitle(tx.title)}»`, true);
    }
    const title = safeTitle(tx.title);
    this.undoStack.push({
      transactionId,
      title,
      before: clone(this.ir),
      after: clone(newIr),
      diff: clone(diff),
    });
    this.redoStack = [];
    this.ir = newIr;
    const logEntry = this.pushLog(transactionId, tx.actor, title, 'applied', 'اعمال شد', diff);
    return {
      transactionId,
      diff,
      irFingerprint: fingerprintIr(this.ir),
      undoDepth: this.undoStack.length,
      redoDepth: this.redoStack.length,
      logEntry,
      autoCheckpoint,
    };
  }

  undo(actor: Actor = 'human'): HistoryResult {
    const entry = this.undoStack.pop();
    if (!entry) throw new BusError({ kind: 'nothingToUndo', message: 'چیزی برای برگشت نیست' });
    this.redoStack.push(entry);
    this.ir = clone(entry.before);
    const logEntry = this.pushLog(
      entry.transactionId,
      actor,
      entry.title,
      'undone',
      'برگشت داده شد',
      reverseDiff(entry.diff),
    );
    return {
      transactionId: entry.transactionId,
      revertedCount: 1,
      irFingerprint: fingerprintIr(this.ir),
      undoDepth: this.undoStack.length,
      redoDepth: this.redoStack.length,
      logEntry,
    };
  }

  redo(actor: Actor = 'human'): HistoryResult {
    const entry = this.redoStack.pop();
    if (!entry) throw new BusError({ kind: 'nothingToRedo', message: 'چیزی برای از نو نیست' });
    this.undoStack.push(entry);
    this.ir = clone(entry.after);
    const logEntry = this.pushLog(
      entry.transactionId,
      actor,
      entry.title,
      'redone',
      'از نو اعمال شد',
      entry.diff,
    );
    return {
      transactionId: entry.transactionId,
      revertedCount: 1,
      irFingerprint: fingerprintIr(this.ir),
      undoDepth: this.undoStack.length,
      redoDepth: this.redoStack.length,
      logEntry,
    };
  }

  undoUntil(transactionId: string, actor: Actor = 'human'): HistoryResult {
    if (!this.undoStack.some((e) => e.transactionId === transactionId)) {
      throw new BusError({ kind: 'transactionNotFound', id: transactionId, message: 'تراکنش پیدا نشد' });
    }
    let count = 0;
    let lastLog: LogEntry | null = null;
    for (;;) {
      const entry = this.undoStack.pop();
      if (!entry) throw new BusError({ kind: 'nothingToUndo' });
      this.redoStack.push(entry);
      this.ir = clone(entry.before);
      count += 1;
      lastLog = this.pushLog(
        entry.transactionId,
        actor,
        entry.title,
        'undone',
        'برگشت داده شد',
        reverseDiff(entry.diff),
      );
      if (entry.transactionId === transactionId) break;
    }
    return {
      transactionId,
      revertedCount: count,
      irFingerprint: fingerprintIr(this.ir),
      undoDepth: this.undoStack.length,
      redoDepth: this.redoStack.length,
      logEntry: lastLog!,
    };
  }

  createCheckpoint(name: string, auto = false): Checkpoint {
    const safeName = name.trim() ? safeTitle(name) : 'چک‌پوینت';
    const checkpoint: Checkpoint = {
      id: this.nextId('cp'),
      name: safeName,
      fingerprint: fingerprintIr(this.ir),
      auto,
      createdAtMs: nowMs(),
      ir: clone(this.ir),
    };
    this.checkpoints.push(checkpoint);
    this.pushLog(null, 'system', safeName, 'checkpoint', 'چک‌پوینت ساخته شد', []);
    return checkpoint;
  }

  restoreCheckpoint(id: string, actor: Actor = 'human'): TransactionResult {
    const cp = this.checkpoints.find((c) => c.id === id);
    if (!cp) {
      throw new BusError({ kind: 'checkpointNotFound', id, message: 'چک‌پوینت پیدا نشد' });
    }
    const before = clone(this.ir);
    const after = clone(cp.ir);
    const diff = diffIr(before, after);
    const transactionId = this.nextId('restore');
    const title = `بازگردانی چک‌پوینت «${cp.name}»`;
    this.undoStack.push({ transactionId, title, before, after: clone(after), diff: clone(diff) });
    this.redoStack = [];
    this.ir = after;
    const logEntry = this.pushLog(transactionId, actor, title, 'applied', 'چک‌پوینت بازگردانده شد', diff);
    return {
      transactionId,
      diff,
      irFingerprint: fingerprintIr(this.ir),
      undoDepth: this.undoStack.length,
      redoDepth: this.redoStack.length,
      logEntry,
      autoCheckpoint: null,
    };
  }
}

export function systemToastError(e: unknown): BusErrorData {
  if (e instanceof BusError) return e.data;
  return { kind: 'invalidTransaction', message: e instanceof Error ? e.message : String(e) };
}

export function translateKey(ir: ProjectIr, key: string, locale?: string): string {
  const loc = locale ?? ir.i18n.defaultLocale;
  return ir.i18n.strings[loc]?.[key] ?? ir.i18n.strings[ir.i18n.defaultLocale]?.[key] ?? key;
}

export function pageOf(ir: ProjectIr, pageId: string): Page | undefined {
  return ir.pages.find((p) => p.id === pageId);
}
