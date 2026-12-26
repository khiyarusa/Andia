import type { Json, Node, ProjectIr, Workflow } from '../ir/types';
import { translateKey } from '../ir/bus';
import { describeStep, type TraceEntry } from '../logic/blocks';

export interface CartItem {
  productId: string;
  qty: number;
}

export interface PreviewState {
  pageId: string;
  history: string[];
  data: Record<string, Json>;
  errors: Record<string, string>;
  toast: string | null;
  orders: Json[];
  routeMiss?: boolean;
  route?: string;
  trace?: TraceEntry[];
}

export interface WorkflowContext {
  rowId?: string;
  formId?: string;
}

export function createPreviewState(ir: ProjectIr, pageId?: string): PreviewState {
  const data: Record<string, Json> = {};
  for (const st of ir.logic.appState) data[st.name] = clone(st.initial);
  for (const p of ir.pages) {
    for (const st of p.state) {
      if (!(st.name in data)) data[st.name] = clone(st.initial);
    }
  }
  return {
    pageId: pageId ?? ir.app.startPageId,
    history: [],
    data,
    errors: {},
    toast: null,
    orders: [],
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function toLatinDigits(input: string): string {
  return input.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function formatNumberFa(value: number): string {
  return toPersianDigits(Math.round(value).toLocaleString('en-US')).replace(/,/g, '٬');
}

export function formatMoneyFa(value: number): string {
  return `${formatNumberFa(value)} تومان`;
}

export function formatDateFa(value: string): string {
  return toPersianDigits(value);
}

export function formatBound(value: Json | undefined, format?: string): string {
  if (value === undefined || value === null) return '';
  if (format === 'money') return formatMoneyFa(Number(value) || 0);
  if (format === 'number') return formatNumberFa(Number(value) || 0);
  if (format === 'date') return formatDateFa(String(value));
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return toPersianDigits(String(value));
  return JSON.stringify(value);
}

export function findTableRow(ir: ProjectIr, rowId: string): Record<string, Json> | null {
  for (const table of ir.data.tables) {
    const row = table.rows.find((r) => r.id === rowId);
    if (row) return row;
  }
  return null;
}

function getWorkflow(ir: ProjectIr, id: string): Workflow | undefined {
  return ir.logic.workflows.find((w) => w.id === id);
}

function t(ir: ProjectIr, key: string, fallback: string): string {
  if (!key) return fallback;
  const value = translateKey(ir, key);
  return value === key ? fallback : value;
}

export function runWorkflow(
  ir: ProjectIr,
  prev: PreviewState,
  workflowId: string,
  ctx: WorkflowContext = {},
): PreviewState {
  const wf = getWorkflow(ir, workflowId);
  if (!wf) return prev;
  let state: PreviewState = {
    ...prev,
    data: clone(prev.data),
    history: [...prev.history],
    orders: clone(prev.orders),
  };
  const trace: TraceEntry[] = [...(state.trace ?? [])];
  for (let i = 0; i < wf.steps.length; i += 1) {
    const step = wf.steps[i];
    state = runStep(ir, state, step.op, step.params, ctx);
    trace.push({
      workflowId: workflowId,
      stepIndex: i,
      op: step.op,
      params: step.params,
      summary: describeStep(step),
      timestampMs: Date.now(),
    });
    if (trace.length > 60) trace.shift();
  }
  return { ...state, trace };
}

function runStep(
  ir: ProjectIr,
  state: PreviewState,
  op: string,
  params: Record<string, Json>,
  ctx: WorkflowContext,
): PreviewState {
  const data = state.data;
  switch (op) {
    case 'navigate': {
      const pageId = String(params.pageId ?? '');
      if (!ir.pages.some((p) => p.id === pageId)) return state;
      return { ...state, history: [...state.history, state.pageId], pageId, errors: {} };
    }
    case 'navigateBack': {
      const history = [...state.history];
      const back = history.pop();
      const pageId = back && ir.pages.some((p) => p.id === back) ? back : ir.app.startPageId;
      return { ...state, history, pageId, errors: {} };
    }
    case 'state.set': {
      if (typeof params.name === 'string') data[params.name] = clone(params.value);
      return { ...state, data };
    }
    case 'state.toggle': {
      if (typeof params.name === 'string') data[params.name] = data[params.name] !== true;
      return { ...state, data };
    }
    case 'state.add': {
      if (typeof params.name === 'string') {
        const delta = typeof params.value === 'number' ? params.value : 1;
        data[params.name] = (typeof data[params.name] === 'number' ? (data[params.name] as number) : 0) + delta;
      }
      return { ...state, data };
    }
    case 'state.calc': {
      const target = typeof params.target === 'string' ? params.target : typeof params.name === 'string' ? params.name : '';
      if (!target) return state;
      const operand = (v: Json | undefined) => {
        if (typeof v === 'number') return v;
        if (typeof v === 'string') return typeof data[v] === 'number' ? (data[v] as number) : Number(v) || 0;
        return 0;
      };
      const left = operand(params.left);
      const right = operand(params.right);
      const operator = String(params.operator ?? 'add');
      const result = operator === 'sub' ? left - right : operator === 'mul' ? left * right : operator === 'div' ? (right === 0 ? 0 : left / right) : left + right;
      data[target] = Math.round(result * 100) / 100;
      return { ...state, data };
    }
    case 'delay':
      return state;
    case 'selectProduct': {
      let productId: string | null = null;
      if (params.productId === '$row') productId = ctx.rowId ?? null;
      else if (typeof params.productId === 'string' && params.productId !== '$selected') {
        productId = params.productId;
      } else if (ctx.rowId) productId = ctx.rowId;
      if (productId) data.selectedProductId = productId;
      return { ...state, data };
    }
    case 'cart.add': {
      let productId: string | null = null;
      if (typeof params.productId === 'string' && params.productId !== '$selected') productId = params.productId;
      else if (ctx.rowId) productId = ctx.rowId;
      else if (typeof data.selectedProductId === 'string') productId = data.selectedProductId;
      if (!productId) return state;
      const items = Array.isArray(data.cartItems) ? (data.cartItems as unknown as CartItem[]) : [];
      const next = clone(items);
      const existing = next.find((i) => i.productId === productId);
      if (existing) existing.qty += 1;
      else next.push({ productId, qty: 1 });
      data.cartItems = next as unknown as Json;
      return { ...state, data };
    }
    case 'cart.inc':
    case 'cart.dec':
    case 'cart.remove': {
      const pid =
        typeof params.productId === 'string' && params.productId !== '$selected'
          ? params.productId
          : ctx.rowId ?? (typeof data.selectedProductId === 'string' ? data.selectedProductId : null);
      if (!pid) return state;
      const items = Array.isArray(data.cartItems) ? (data.cartItems as unknown as CartItem[]) : [];
      let next = clone(items);
      if (op === 'cart.remove') next = next.filter((i) => i.productId !== pid);
      else {
        const item = next.find((i) => i.productId === pid);
        if (item) {
          item.qty += op === 'cart.inc' ? 1 : -1;
          if (item.qty <= 0) next = next.filter((i) => i.productId !== pid);
        }
      }
      data.cartItems = next as unknown as Json;
      return { ...state, data };
    }
    case 'cart.clear': {
      data.cartItems = [] as unknown as Json;
      return { ...state, data };
    }
    case 'order.submit': {
      const formId = typeof params.formId === 'string' ? params.formId : ctx.formId;
      if (formId) {
        const result = validateForm(ir, state, formId);
        if (!result.ok) {
          return { ...state, errors: result.errors };
        }
      }
      const items = Array.isArray(data.cartItems) ? (data.cartItems as unknown as CartItem[]) : [];
      if (items.length === 0) {
        return { ...state, toast: t(ir, 'cart.empty', 'سبد خالی است') };
      }
      const order = {
        id: `order_${state.orders.length + 1}`,
        customer: String(data.orderName ?? ''),
        phone: String(data.orderPhone ?? ''),
        address: String(data.orderAddress ?? ''),
        note: String(data.orderNote ?? ''),
        items: clone(items),
        total: cartTotal(ir, items),
      };
      data.orderPlaced = true;
      data.cartItems = [] as unknown as Json;
      return {
        ...state,
        data,
        orders: [...state.orders, order as unknown as Json],
        errors: {},
        toast: t(ir, 'order.success', 'سفارش ثبت شد'),
      };
    }
    case 'toast': {
      const key = typeof params.messageKey === 'string' ? params.messageKey : '';
      return { ...state, toast: t(ir, key, key || 'انجام شد') };
    }
    case 'workflow.call': {
      const target = typeof params.workflowId === 'string' ? params.workflowId : '';
      return target ? runWorkflow(ir, state, target, ctx) : state;
    }
    default:
      return state;
  }
}

export function cartTotal(ir: ProjectIr, items: CartItem[]): number {
  return items.reduce((sum, item) => {
    const row = findTableRow(ir, item.productId);
    const price = row && typeof row.price === 'number' ? row.price : 0;
    return sum + price * item.qty;
  }, 0);
}

export function collectDescendantIds(node: Node, out: string[] = []): string[] {
  out.push(node.id);
  node.children.forEach((c) => collectDescendantIds(c, out));
  return out;
}

export function findNode(root: Node, id: string): Node | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const found = findNode(c, id);
    if (found) return found;
  }
  return null;
}

export function validateForm(
  ir: ProjectIr,
  state: PreviewState,
  formId: string,
): { ok: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  for (const page of ir.pages) {
    const form = findNode(page.root, formId);
    if (!form) continue;
    const ids = new Set(collectDescendantIds(form));
    for (const rule of ir.logic.validations) {
      if (!ids.has(rule.fieldId)) continue;
      const field = findNode(page.root, rule.fieldId);
      if (!field) continue;
      const sk = typeof field.props.stateKey === 'string' ? field.props.stateKey : '';
      const raw = state.data[sk];
      const value = typeof raw === 'string' ? raw.trim() : raw == null ? '' : String(raw);
      const latin = toLatinDigits(value);
      let failed = false;
      switch (rule.rule) {
        case 'required':
          failed = value.length === 0;
          break;
        case 'phone':
          failed = !/^09\d{9}$/.test(latin);
          break;
        case 'number':
          failed = latin.length > 0 && !/^-?\d+(\.\d+)?$/.test(latin);
          break;
        case 'email':
          failed = latin.length > 0 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(latin);
          break;
        case 'minLength':
          failed = value.length < Number(rule.param ?? 1);
          break;
        case 'maxLength':
          failed = value.length > Number(rule.param ?? 999);
          break;
        case 'integer':
          failed = latin.length > 0 && !/^-?\d+$/.test(latin);
          break;
        case 'min':
          failed = latin.length > 0 && Number(latin) < Number(rule.param ?? 0);
          break;
        case 'max':
          failed = latin.length > 0 && Number(latin) > Number(rule.param ?? Number.MAX_SAFE_INTEGER);
          break;
        case 'jalaliDate':
          failed = value.length > 0 && !/^1[34]\d{2}\/(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])$/.test(latin.replace(/-/g, '/'));
          break;
        case 'fileSize': {
          const sizeMb = Number(state.data[`${sk}SizeMb`] ?? 0);
          failed = value.length > 0 && sizeMb > Number(rule.param ?? 5);
          break;
        }
        default:
          failed = false;
      }
      if (failed && !errors[rule.fieldId]) errors[rule.fieldId] = rule.message;
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export function normalizeCartItems(value: Json | undefined): CartItem[] {
  return Array.isArray(value) ? (value as unknown as CartItem[]) : [];
}

export interface FormDraftRecord {
  formId: string;
  savedAtMs: number;
  data: Record<string, Json>;
}

const draftMemory = new Map<string, FormDraftRecord>();

function draftStorageKey(formId: string): string {
  return `andia.draft.${formId}`;
}

/** ذخیره‌ی پیش‌نویس فرم؛ در مرورگر امن و در نبود حافظه در همان نشست می‌ماند. */
export function saveFormDraft(formId: string, data: Record<string, Json>): FormDraftRecord {
  const record: FormDraftRecord = { formId, savedAtMs: Date.now(), data: clone(data) };
  draftMemory.set(formId, record);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(draftStorageKey(formId), JSON.stringify(record));
  } catch {
    // دسترسی به حافظه در محیط محدود ممکن نیست؛ نسخه‌ی حافظه کافی است
  }
  return record;
}

export function loadFormDraft(formId: string): FormDraftRecord | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(draftStorageKey(formId));
      if (raw) {
        const parsed = JSON.parse(raw) as FormDraftRecord;
        if (parsed && parsed.formId === formId && parsed.data) return parsed;
      }
    }
  } catch {
    // نادیده گرفتن پیش‌نویس خراب
  }
  return draftMemory.get(formId) ?? null;
}

export function clearFormDraft(formId: string): void {
  draftMemory.delete(formId);
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(draftStorageKey(formId));
  } catch {
    // نادیده گرفتن
  }
}
