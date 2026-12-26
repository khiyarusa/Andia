// منطق بلوکی و ورک‌فلو (مرحله ۱۶): بلوک‌های ساده، قالب‌های رفتار و ردیابی اجرا.
import type { Json, ProjectIr, Workflow, WorkflowStep } from '../ir/types';

export interface BlockDef {
  op: string;
  label: string;
  hint: string;
  grouped: 'event' | 'state' | 'flow' | 'cart' | 'time';
}

export const BLOCK_CATALOG: BlockDef[] = [
  { op: 'navigate', label: 'رفتن به صفحه', hint: 'صفحه‌ی مقصد را انتخاب کن', grouped: 'flow' },
  { op: 'navigateBack', label: 'برگشت', hint: 'به صفحه‌ی قبلی برگرد', grouped: 'flow' },
  { op: 'state.set', label: 'تنظیم مقدار', hint: 'یک استیت را مقدار بده', grouped: 'state' },
  { op: 'state.toggle', label: 'روشن/خاموش کردن', hint: 'استیت بولی را برعکس کن', grouped: 'state' },
  { op: 'state.add', label: 'اضافه کردن عدد', hint: 'به استیت عددی مقدار اضافه کن', grouped: 'state' },
  { op: 'state.calc', label: 'محاسبه', hint: 'جمع، تفریق، ضرب یا تقسیم دو مقدار', grouped: 'state' },
  { op: 'cart.add', label: 'افزودن به سبد', hint: 'کالای انتخاب‌شده را به سبد بگذار', grouped: 'cart' },
  { op: 'cart.inc', label: 'یکی بیشتر', hint: 'تعداد کالا در سبد را زیاد کن', grouped: 'cart' },
  { op: 'cart.dec', label: 'یکی کمتر', hint: 'تعداد کالا در سبد را کم کن', grouped: 'cart' },
  { op: 'cart.remove', label: 'حذف از سبد', hint: 'کالا را از سبد بردار', grouped: 'cart' },
  { op: 'cart.clear', label: 'خالی کردن سبد', hint: 'همه‌ی سبد را پاک کن', grouped: 'cart' },
  { op: 'selectProduct', label: 'انتخاب کالا', hint: 'کالای ردیف را انتخاب کن', grouped: 'cart' },
  { op: 'order.submit', label: 'ثبت سفارش', hint: 'فرم را اعتبارسنجی و سفارش ثبت کن', grouped: 'flow' },
  { op: 'toast', label: 'پیام کوتاه', hint: 'پیام انسانی به کاربر نشان بده', grouped: 'flow' },
  { op: 'workflow.call', label: 'صدا زدن ورک‌فلو', hint: 'ورک‌فلوی دیگر را اجرا کن', grouped: 'flow' },
  { op: 'delay', label: 'تایمر', hint: 'کمی صبر کن بعد ادامه بده', grouped: 'time' },
];

export interface BehaviorTemplate {
  id: string;
  label: string;
  hint: string;
  events: ('tap' | 'rowTap')[];
  build: (ir: ProjectIr, pageId: string, nodeId: string) => { workflow: Workflow; steps: string[] };
}

function nextWfId(ir: ProjectIr, base: string): string {
  let n = 1;
  while (ir.logic.workflows.some((w) => w.id === `${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

export const BEHAVIOR_TEMPLATES: BehaviorTemplate[] = [
  {
    id: 'navigate-back',
    label: 'برگشت به صفحه‌ی قبل',
    hint: 'برای دکمه‌ی برگشت در نوار بالا یا پایان فرم',
    events: ['tap'],
    build: (ir, _pageId, nodeId) => ({
      workflow: {
        id: nextWfId(ir, 'wf_back'),
        title: 'برگشت',
        trigger: 'tap',
        sourceId: nodeId,
        steps: [{ op: 'navigateBack', params: {} }],
      },
      steps: ['برگشت به صفحه‌ی قبلی'],
    }),
  },
  {
    id: 'toast-message',
    label: 'نمایش پیام کوتاه',
    hint: 'پیام دوستانه بعد از لمس دکمه',
    events: ['tap'],
    build: (ir, _pageId, nodeId) => ({
      workflow: {
        id: nextWfId(ir, 'wf_msg'),
        title: 'نمایش پیام',
        trigger: 'tap',
        sourceId: nodeId,
        steps: [{ op: 'toast', params: { messageKey: 'wf_message_text' } }],
      },
      steps: ['نمایش پیام کوتاه به کاربر'],
    }),
  },
  {
    id: 'go-cart',
    label: 'رفتن به سبد خرید',
    hint: 'دکمه‌ی سبد در هدر یا بعد از افزودن کالا',
    events: ['tap'],
    build: (ir, _pageId, nodeId) => {
      const cart = ir.pages.find((p) => p.route === '/cart') ?? ir.pages.find((p) => p.id.includes('cart'));
      return {
        workflow: {
          id: nextWfId(ir, 'wf_cart'),
          title: 'رفتن به سبد',
          trigger: 'tap',
          sourceId: nodeId,
          steps: [{ op: 'navigate', params: { pageId: cart?.id ?? ir.pages[0].id } }],
        },
        steps: [`رفتن به صفحه‌ی «${cart?.title ?? 'سبد'}»`],
      };
    },
  },
  {
    id: 'clear-cart',
    label: 'خالی کردن سبد',
    hint: 'برای دکمه‌ی پاک کردن سبد',
    events: ['tap'],
    build: (ir, _pageId, nodeId) => ({
      workflow: {
        id: nextWfId(ir, 'wf_clear'),
        title: 'خالی کردن سبد',
        trigger: 'tap',
        sourceId: nodeId,
        steps: [{ op: 'cart.clear', params: {} }],
      },
      steps: ['خالی کردن همه‌ی اقلام سبد'],
    }),
  },
];

export function templateById(id: string): BehaviorTemplate | undefined {
  return BEHAVIOR_TEMPLATES.find((t) => t.id === id);
}

export function validateBlocks(ir: ProjectIr, steps: WorkflowStep[]): string[] {
  const errors: string[] = [];
  const stateNames = new Set([
    ...ir.logic.appState.map((s) => s.name),
    ...ir.pages.flatMap((p) => p.state.map((s) => s.name)),
  ]);
  const kinds = new Map<string, string>([
    ...ir.logic.appState.map((s) => [s.name, s.kind] as [string, string]),
    ...ir.pages.flatMap((p) => p.state.map((s) => [s.name, s.kind] as [string, string])),
  ]);
  const pageIds = new Set(ir.pages.map((p) => p.id));
  for (const step of steps) {
    const block = BLOCK_CATALOG.find((b) => b.op === step.op);
    if (!block) {
      errors.push(`بلوک «${step.op}» شناخته‌شده نیست.`);
      continue;
    }
    if (step.op === 'navigate' && (typeof step.params.pageId !== 'string' || !pageIds.has(step.params.pageId))) {
      errors.push('بلوک رفتن به صفحه، صفحه‌ی مقصد معتبر ندارد.');
    }
    if (['state.set', 'state.toggle', 'state.add', 'state.calc'].includes(step.op)) {
      const name = typeof step.params.name === 'string' ? step.params.name : typeof step.params.target === 'string' ? step.params.target : '';
      if (!stateNames.has(name)) errors.push(`استیت «${name}» برای بلوک پیدا نشد.`);
      if (stateNames.has(name)) {
        if (step.op === 'state.toggle' && kinds.get(name) !== 'bool') errors.push('بلوک روشن/خاموش فقط برای استیت بولی است.');
        if (['state.add', 'state.calc'].includes(step.op) && kinds.get(name) !== 'number') errors.push('بلوک محاسبه فقط برای استیت عددی است.');
      }
    }
  }
  return errors;
}

export interface TraceEntry {
  workflowId: string;
  stepIndex: number;
  op: string;
  params: Record<string, Json>;
  summary: string;
  timestampMs: number;
}

const OP_LABELS: Record<string, string> = Object.fromEntries(BLOCK_CATALOG.map((b) => [b.op, b.label]));

export function describeStep(step: WorkflowStep): string {
  const label = OP_LABELS[step.op] ?? step.op;
  const parts = Object.entries(step.params)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' · ');
  return parts ? `${label} (${parts})` : label;
}

export function traceSummary(trace: TraceEntry[]): string {
  if (!trace.length) return 'هنوز منطقی اجرا نشده است.';
  return trace.map((t) => `${t.stepIndex + 1}. ${t.summary}`).join(' → ');
}
