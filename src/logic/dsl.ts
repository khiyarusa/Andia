// DSL تایپ‌دار منطق Andia (مرحله ۳۰): تبدیل دوطرفه‌ی بلوک/ورک‌فلو ↔ متن خوانا،
// اعتبارسنجی نوع قبل از بیلد با خطای انسانی و نگاشت به صفحه/ورک‌فلو، و تکمیل Monaco.
import type { Command, Json, ProjectIr, Workflow, WorkflowStep } from '../ir/types';
import { BLOCK_CATALOG, validateBlocks } from './blocks';

export interface DslIssue {
  line: number;
  message: string;
  workflowId?: string;
  pageId?: string;
  stepIndex?: number;
}

export interface DslParseResult {
  ok: boolean;
  workflows: Workflow[];
  issues: DslIssue[];
  commands: Command[];
}

const TRIGGERS = new Set(['tap', 'rowTap', 'submit', 'init', 'appStart', 'timer']);

function unquote(raw: string): string | null {
  const s = raw.trim();
  if (!(s.startsWith('"') && s.endsWith('"') && s.length >= 2)) return null;
  try {
    const parsed = JSON.parse(s) as unknown;
    return typeof parsed === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function quote(s: string): string {
  return JSON.stringify(s);
}

function parseLiteral(raw: string): Json | null {
  const s = raw.trim();
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const str = unquote(s);
  if (str !== null) return str;
  return null;
}

function literalText(v: Json): string {
  if (typeof v === 'string') return quote(v);
  return JSON.stringify(v);
}

function tokenizeLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inString = false;
  let escaped = false;
  for (const ch of line) {
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      cur += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      cur += ch;
      continue;
    }
    if (!inString && /\s/.test(ch)) {
      if (cur) out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/** چاپ قطعی یک ورک‌فلو به DSL؛ ترتیب و فاصله‌ها همیشه یکسان است. */
export function printWorkflow(wf: Workflow): string {
  const header = `workflow ${wf.id} ${quote(wf.title)} on ${wf.trigger}${wf.sourceId ? ` source ${wf.sourceId}` : ''} {`;
  const lines = [header];
  for (const st of wf.steps) lines.push(`  ${printStep(st)}`);
  lines.push('}');
  return lines.join('\n');
}

export function printStep(st: WorkflowStep): string {
  const p = st.params;
  switch (st.op) {
    case 'navigate':
      return `navigate ${String(p.pageId ?? '')}`;
    case 'navigateBack':
      return 'back';
    case 'state.set':
      return `set ${String(p.name ?? '')} = ${literalText(p.value ?? null)}`;
    case 'state.toggle':
      return `toggle ${String(p.name ?? '')}`;
    case 'state.add':
      return `add ${String(p.name ?? '')} ${String(p.value ?? 0)}`;
    case 'state.calc':
      return `calc ${String(p.target ?? '')} = ${typeof p.left === 'string' && !/^-?\d/.test(p.left) ? p.left : String(p.left)} ${String(p.operator ?? 'add')} ${
        typeof p.right === 'string' && !/^-?\d/.test(p.right) ? p.right : String(p.right)
      }`;
    case 'cart.add':
      return p.productId ? `cart.add ${String(p.productId)}` : 'cart.add';
    case 'cart.inc':
      return 'cart.inc';
    case 'cart.dec':
      return 'cart.dec';
    case 'cart.remove':
      return p.productId ? `cart.remove ${String(p.productId)}` : 'cart.remove';
    case 'cart.clear':
      return 'cart.clear';
    case 'selectProduct':
      return p.productId ? `selectProduct ${String(p.productId)}` : 'selectProduct';
    case 'order.submit':
      return p.formId ? `order.submit ${String(p.formId)}` : 'order.submit';
    case 'toast':
      return `toast ${quote(String(p.messageKey ?? ''))}`;
    case 'workflow.call':
      return `call ${String(p.workflowId ?? '')}`;
    case 'delay':
      return `delay ${String(p.ms ?? 0)}`;
    default:
      return `${st.op} ${JSON.stringify(st.params)}`;
  }
}

export function printDsl(workflows: Workflow[]): string {
  return workflows.map(printWorkflow).join('\n\n');
}

export function workflowsToDsl(ir: ProjectIr): string {
  return printDsl(ir.logic.workflows);
}

/** تکمیل‌های Monaco بر اساس ساختار واقعی IR و کاتالوگ بلوک‌ها. */
export function dslCompletions(ir: ProjectIr): { label: string; detail: string; insertText: string }[] {
  const stateNames = Array.from(
    new Set([
      ...ir.logic.appState.map((s) => s.name),
      ...ir.pages.flatMap((p) => p.state.map((s) => s.name)),
    ]),
  );
  const items: { label: string; detail: string; insertText: string }[] = [];
  for (const b of BLOCK_CATALOG) {
    items.push({ label: b.op, detail: b.label, insertText: b.op });
  }
  for (const p of ir.pages) items.push({ label: p.id, detail: `صفحه: ${p.title}`, insertText: p.id });
  for (const name of stateNames) items.push({ label: name, detail: 'استیت', insertText: name });
  for (const wf of ir.logic.workflows) items.push({ label: wf.id, detail: `ورک‌فلو: ${wf.title}`, insertText: wf.id });
  for (const t of TRIGGERS) items.push({ label: t, detail: 'رویداد شروع', insertText: t });
  return items;
}

export const DSL_GUIDE: { structure: string; example: string; description: string }[] = [
  { structure: 'workflow', example: 'workflow wf_welcome "خوش‌آمد" on appStart { ... }', description: 'هر ورک‌فلو با شناسه، عنوان و رویداد شروع؛ رویداد لمسی با source شناسه‌ی جزء.' },
  { structure: 'navigate', example: 'navigate page_cart', description: 'رفتن به صفحه‌ی موجود؛ نام صفحه باید در پروژه باشد.' },
  { structure: 'back', example: 'back', description: 'برگشت به صفحه‌ی قبلی.' },
  { structure: 'state.set', example: 'set counter = 2', description: 'مقدار استیت با نوع سازگار: عدد، بولی یا رشته‌ی داخل گیومه.' },
  { structure: 'state.toggle', example: 'toggle flag', description: 'برعکس کردن استیت بولی.' },
  { structure: 'state.add', example: 'add counter 3', description: 'اضافه کردن عدد به استیت عددی.' },
  { structure: 'state.calc', example: 'calc total = counter * 2', description: 'محاسبه‌ی + - * / با استیت عددی یا عدد؛ روی استیت عددی.' },
  { structure: 'cart', example: 'cart.add\ncart.inc\ncart.dec\ncart.clear', description: 'کار با سبد خرید؛ productId اختیاری و وابسته به ردیف یا کالای انتخاب‌شده.' },
  { structure: 'toast', example: 'toast agent.toast', description: 'نمایش پیام کوتاه با کلید متنی که در زبان پیش‌فرض پروژه هست.' },
  { structure: 'call', example: 'call wf_other', description: 'صدا زدن ورک‌فلوی دیگر؛ شناسه باید در همین DSL یا پروژه باشد.' },
  { structure: 'delay', example: 'delay 250', description: 'تأخیر میلی‌ثانیه‌ای بین ۰ تا ۶۰۰۰۰.' },
];

/** تحلیل متن DSL با اعتبارسنجی نوع و ارجاع قبل از هر تغییری روی IR. */
export function parseDsl(source: string, ir: ProjectIr): DslParseResult {
  const issues: DslIssue[] = [];
  const workflows: Workflow[] = [];
  const lines = source.split(/\r?\n/);
  const pageIds = new Set(ir.pages.map((p) => p.id));
  const formIds = new Set<string>();
  for (const p of ir.pages) {
    const walk = (n: ProjectIr['pages'][number]['root']) => {
      if (n.type === 'Form') formIds.add(n.id);
      n.children.forEach(walk);
    };
    walk(p.root);
  }
  const defaultStrings = ir.i18n.strings[ir.i18n.defaultLocale] ?? {};
  const appState = new Map(ir.logic.appState.map((s) => [s.name, s.kind] as [string, string]));
  const pageState = new Map(ir.pages.flatMap((p) => p.state.map((s) => [s.name, s.kind] as [string, string])));
  const kindOf = (name: string) => appState.get(name) ?? pageState.get(name);
  const allStateNames = new Set([...appState.keys(), ...pageState.keys()]);
  const existingWfIds = new Set(ir.logic.workflows.map((w) => w.id));
  const declaredWfIds = new Set<string>();

  // اول شناسه‌ی ورک‌فلوها را جمع کن تا call به ورک‌فلوی بعدی هم مجاز باشد.
  for (const line of lines) {
    const trimmed = stripComment(line).trim();
    if (!trimmed.startsWith('workflow ')) continue;
    const toks = tokenizeLine(trimmed);
    if (toks.length >= 2) declaredWfIds.add(toks[1]);
  }

  let current: Workflow | null = null;
  let currentLine = 0;
  const finish = () => {
    if (!current) return;
    const blockErrors = validateBlocks(ir, current.steps);
    for (const msg of blockErrors) {
      if (!issues.some((i) => i.workflowId === current!.id && i.message === msg)) {
        issues.push({ line: currentLine, message: msg, workflowId: current.id });
      }
    }
    workflows.push(current);
    current = null;
  };

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const trimmed = stripComment(lines[idx]).trim();
    if (!trimmed) continue;
    if (!current) {
      if (!trimmed.startsWith('workflow ')) {
        issues.push({ line: lineNo, message: 'هر متن DSL باید با خط workflow شروع شود.' });
        continue;
      }
      if (!trimmed.endsWith('{')) {
        issues.push({ line: lineNo, message: 'بعد از عنوان ورک‌فلو آکولاد { لازم است.' });
        continue;
      }
      const toks = tokenizeLine(trimmed.slice(0, -1).trim());
      const id = toks[1] ?? '';
      const title = unquote(toks[2] ?? '');
      const onIdx = toks.indexOf('on');
      const trigger = onIdx >= 0 ? toks[onIdx + 1] : '';
      const sourceIdx = toks.indexOf('source');
      const sourceId = sourceIdx >= 0 ? toks[sourceIdx + 1] ?? null : null;
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) {
        issues.push({ line: lineNo, message: 'شناسه‌ی ورک‌فلو باید انگلیسی و با حرف یا _ شروع شود.' });
        continue;
      }
      if (!title) {
        issues.push({ line: lineNo, message: 'عنوان فارسی ورک‌فلو داخل گیومه لازم است.', workflowId: id });
        continue;
      }
      if (!TRIGGERS.has(trigger)) {
        issues.push({ line: lineNo, message: `رویداد «${trigger}» شناخته نشد؛ یکی از appStart، init، timer، submit، tap یا rowTap.`, workflowId: id });
        continue;
      }
      if ((trigger === 'tap' || trigger === 'rowTap') && !sourceId) {
        issues.push({ line: lineNo, message: 'رویداد لمسی به source (شناسه‌ی جزء) نیاز دارد.', workflowId: id });
        continue;
      }
      if (sourceId) {
        const owner = ir.pages.some((p) => nodeExists(p.root, sourceId));
        if (!owner) {
          issues.push({ line: lineNo, message: `جزء منبع «${sourceId}» در پروژه پیدا نشد.`, workflowId: id });
          continue;
        }
      }
      if (existingWfIds.has(id) && !declaredWfIds.has(id)) {
        issues.push({ line: lineNo, message: `شناسه‌ی ورک‌فلو «${id}» تکراری است.`, workflowId: id });
        continue;
      }
      current = { id, title, trigger, sourceId, steps: [] };
      currentLine = lineNo;
      continue;
    }
    if (trimmed === '}') {
      finish();
      continue;
    }
    const toks = tokenizeLine(trimmed);
    const op = toks[0];
    const wfId = current.id;
    const fail = (message: string) => issues.push({ line: lineNo, message, workflowId: wfId, stepIndex: current!.steps.length });
    switch (op) {
      case 'navigate': {
        const pageId = toks[1] ?? '';
        if (!pageIds.has(pageId)) {
          const page = ir.pages.find((p) => p.route === pageId || p.title === pageId);
          fail(page ? `صفحه‌ی «${pageId}» را باید با شناسه‌ی «${page.id}» بنویسی.` : `صفحه‌ی مقصد «${pageId}» در پروژه پیدا نشد.`);
          break;
        }
        current.steps.push({ op: 'navigate', params: { pageId } });
        break;
      }
      case 'back':
        current.steps.push({ op: 'navigateBack', params: {} });
        break;
      case 'set': {
        const name = toks[1] ?? '';
        const eq = toks.indexOf('=');
        if (!allStateNames.has(name)) {
          fail(`استیت «${name}» تعریف نشده است.`);
          break;
        }
        if (eq < 0 || toks.length < eq + 2) {
          fail(`مقدار ${name} را بعد از = بنویس.`);
          break;
        }
        const value = parseLiteral(toks.slice(eq + 1).join(' '));
        if (value === null) {
          fail(`مقدار ${name} معتبر نیست؛ عدد، true/false یا رشته‌ی داخل گیومه بنویس.`);
          break;
        }
        const kind = kindOf(name);
        const matches = (kind === 'number' && typeof value === 'number') ||
          (kind === 'bool' && typeof value === 'boolean') ||
          (kind === 'string' && typeof value === 'string') ||
          (kind === 'list' && Array.isArray(value)) ||
          (kind === 'object' && typeof value === 'object');
        if (!matches) {
          fail(`نوع مقدار با استیت «${name}» (${kind}) نمی‌خواند.`);
          break;
        }
        current.steps.push({ op: 'state.set', params: { name, value } });
        break;
      }
      case 'toggle': {
        const name = toks[1] ?? '';
        if (!allStateNames.has(name)) fail(`استیت «${name}» تعریف نشده است.`);
        else if (kindOf(name) !== 'bool') fail(`استیت «${name}» بولی نیست؛ toggle فقط برای bool است.`);
        else current.steps.push({ op: 'state.toggle', params: { name } });
        break;
      }
      case 'add': {
        const name = toks[1] ?? '';
        const amount = Number(toks[2]);
        if (!allStateNames.has(name)) fail(`استیت «${name}» تعریف نشده است.`);
        else if (kindOf(name) !== 'number') fail(`استیت «${name}» عددی نیست؛ add فقط برای number است.`);
        else if (!Number.isFinite(amount)) fail(`عدد بعد از ${name} معتبر نیست.`);
        else current.steps.push({ op: 'state.add', params: { name, value: amount } });
        break;
      }
      case 'calc': {
        const target = toks[1] ?? '';
        const eq = toks.indexOf('=');
        if (!allStateNames.has(target)) fail(`استیت هدف «${target}» تعریف نشده است.`);
        else if (kindOf(target) !== 'number') fail(`استیت هدف «${target}» عددی نیست.`);
        else if (eq < 0 || toks.length < eq + 4) fail('شکل درست: calc target = left + right');
        else {
          const left = parseOperand(toks[eq + 1], allStateNames);
          const operator = toks[eq + 2];
          const right = parseOperand(toks[eq + 3], allStateNames);
          if (left === null || right === null) fail('طرفین محاسبه باید عدد یا استیت عددی باشند.');
          else if (!['add', 'sub', 'mul', 'div', '+', '-', '*', '/'].includes(operator)) fail('عملگر محاسبه باید + - * / باشد.');
          else if (typeof left === 'string' && kindOf(left) !== 'number') fail(`استیت «${left}» در محاسبه عددی نیست.`);
          else if (typeof right === 'string' && kindOf(right) !== 'number') fail(`استیت «${right}» در محاسبه عددی نیست.`);
          else {
            const map: Record<string, string> = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' };
            current.steps.push({ op: 'state.calc', params: { target, left, right, operator: map[operator] ?? operator } });
          }
        }
        break;
      }
      case 'cart.add':
        current.steps.push({ op: 'cart.add', params: toks[1] ? { productId: toks[1] } : {} });
        break;
      case 'cart.inc':
        current.steps.push({ op: 'cart.inc', params: {} });
        break;
      case 'cart.dec':
        current.steps.push({ op: 'cart.dec', params: {} });
        break;
      case 'cart.remove':
        current.steps.push({ op: 'cart.remove', params: toks[1] ? { productId: toks[1] } : {} });
        break;
      case 'cart.clear':
        current.steps.push({ op: 'cart.clear', params: {} });
        break;
      case 'selectProduct':
        current.steps.push({ op: 'selectProduct', params: toks[1] ? { productId: toks[1] } : {} });
        break;
      case 'order.submit': {
        const formId = toks[1];
        if (formId && !formIds.has(formId) && !nodeExistsAny(ir, formId)) {
          fail(`فرم «${formId}» برای ثبت سفارش پیدا نشد.`);
          break;
        }
        current.steps.push({ op: 'order.submit', params: formId ? { formId } : {} });
        break;
      }
      case 'toast': {
        const raw = toks[1] ?? '';
        const key = unquote(raw);
        if (!key || !/^[A-Za-z0-9_.-]+$/.test(key)) {
          fail('کلید toast باید داخل گیومه و انگلیسی باشد؛ مثل toast "agent.toast"');
          break;
        }
        if (!Object.prototype.hasOwnProperty.call(defaultStrings, key)) {
          fail(`کلید متن «${key}» در زبان پیش‌فرض پروژه نیست؛ اول آن را از پنل متن بساز.`);
          break;
        }
        current.steps.push({ op: 'toast', params: { messageKey: key } });
        break;
      }
      case 'call': {
        const target = toks[1] ?? '';
        if (!declaredWfIds.has(target) && !existingWfIds.has(target)) fail(`ورک‌فلوی «${target}» پیدا نشد.`);
        else if (target === wfId) fail('ورک‌فلو نمی‌تواند خودش را صدا بزند.');
        else current.steps.push({ op: 'workflow.call', params: { workflowId: target } });
        break;
      }
      case 'delay': {
        const ms = Number(toks[1]);
        if (!Number.isFinite(ms) || ms < 0 || ms > 60000) fail('تایمر باید بین ۰ تا ۶۰۰۰۰ میلی‌ثانیه باشد.');
        else current.steps.push({ op: 'delay', params: { ms } });
        break;
      }
      default:
        fail(`دستور «${op}» در DSL شناخته نشد؛ راهنما را ببین.`);
    }
  }
  if (current) {
    issues.push({ line: currentLine, message: 'آکولاد بسته‌ی } در انتهای ورک‌فلو جا افتاده است.', workflowId: current.id });
  }
  const commands: Command[] = workflows.map((workflow) => ({ type: 'workflowSet' as const, workflow }));
  return { ok: issues.length === 0, workflows, issues, commands };
}

function parseOperand(token: string | undefined, stateNames: Set<string>): string | number | null {
  if (!token) return null;
  if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token);
  if (stateNames.has(token)) return token;
  return null;
}

function nodeExists(root: ProjectIr['pages'][number]['root'], id: string): boolean {
  if (root.id === id) return true;
  return root.children.some((c) => nodeExists(c, id));
}

function nodeExistsAny(ir: ProjectIr, id: string): boolean {
  return ir.pages.some((p) => nodeExists(p.root, id));
}

function stripComment(line: string): string {
  let inString = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"' && line[i - 1] !== '\\') inString = !inString;
    if (!inString && ch === '#' ) return line.slice(0, i);
    if (!inString && ch === '/' && line[i + 1] === '/') return line.slice(0, i);
  }
  return line;
}

/** اعمال متن DSL روی IR از مسیر فرمان؛ اگر خطایی باشد هیچ فرمانی برنمی‌گردد. */
export function dslToCommands(source: string, ir: ProjectIr): { commands: Command[]; issues: DslIssue[] } {
  const parsed = parseDsl(source, ir);
  if (!parsed.ok) return { commands: [], issues: parsed.issues };
  return { commands: parsed.commands, issues: [] };
}

export interface DslSimulation {
  ok: boolean;
  workflows: number;
  issues: DslIssue[];
}

/** شبیه‌سازی تبدیل بلوک↔DSL: خروجی چاپ‌شده دوباره خوانده می‌شود و باید دقیقاً همان باشد. */
export function roundtripDsl(workflows: Workflow[], ir: ProjectIr): { same: boolean; text: string; issues: DslIssue[] } {
  const text = printDsl(workflows);
  const parsed = parseDsl(text, ir);
  const same = parsed.ok && JSON.stringify(parsed.workflows) === JSON.stringify(workflows);
  return { same, text, issues: parsed.issues };
}
