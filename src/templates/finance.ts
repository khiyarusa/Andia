// قالب مالی شخصی (مرحله ۳۷)
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, button, column, node, page, state, text, titleBar } from './helpers';

export interface MoneyEntry { id: string; kind: 'income' | 'expense'; category: string; amount: number; date: string; note: string }
export const FINANCE_CATEGORIES = ['خوراک', 'حمل‌ونقل', 'خانه', 'درمان', 'هدیه', 'حقوق'];
export function addEntry(entries: MoneyEntry[], entry: Omit<MoneyEntry, 'id'>): { entries: MoneyEntry[]; error: string | null } {
  if (!Number.isFinite(entry.amount) || entry.amount < 0) return { entries, error: 'مبلغ نمی‌تواند منفی باشد.' };
  if (!/^1[34]\d{2}\/(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])$/.test(entry.date)) return { entries, error: 'تاریخ شمسی معتبر بنویس.' };
  if (!FINANCE_CATEGORIES.includes(entry.category)) return { entries, error: 'دسته‌ی خرج شناخته نشد.' };
  const amount = Math.round(entry.amount);
  const next = [...entries, { ...entry, amount, id: `fin_${entries.length + 1}` }];
  return { entries: next, error: null };
}
export function monthOf(date: string): string { return date.split('/').slice(0, 2).join('/'); }
export function report(entries: MoneyEntry[], month: string): { income: number; expense: number; balance: number; byCategory: { category: string; total: number }[] } {
  const scoped = entries.filter((e) => monthOf(e.date) === month);
  const income = scoped.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0);
  const expense = scoped.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0);
  const map = new Map<string, number>();
  for (const e of scoped.filter((x) => x.kind === 'expense')) map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
  return { income, expense, balance: income - expense, byCategory: Array.from(map.entries()).map(([category, total]) => ({ category, total })) };
}
export function budgetRemaining(entries: MoneyEntry[], month: string, budget: number): number {
  return Math.max(-999999999999, Math.round(budget - report(entries, month).expense));
}
export function searchEntries(entries: MoneyEntry[], query: string): MoneyEntry[] {
  const q = query.trim();
  if (!q) return entries;
  return entries.filter((e) => e.note.includes(q) || e.category.includes(q) || String(e.amount).includes(q.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))));
}
export function financeCsv(entries: MoneyEntry[]): string {
  const header = 'id,kind,category,amount,date,note';
  return [header, ...entries.map((e) => [e.id, e.kind, e.category, e.amount, e.date, `"${e.note.replace(/"/g, '""')}"`].join(','))].join('\n');
}

export function buildFinanceTemplate(): ProjectIr {
  const strings: Record<string, string> = {
    'fin.title': 'خرج‌وبرج من', 'fin.entries': 'ثبت خرج و درآمد', 'fin.report': 'گزارش ماه', 'fin.add': 'ثبت کن',
    'fin.kind': 'نوع', 'fin.kindExpense': 'خرج', 'fin.kindIncome': 'درآمد', 'fin.category': 'دسته', 'fin.amount': 'مبلغ (تومان)',
    'fin.date': 'تاریخ شمسی', 'fin.note': 'یادداشت', 'fin.saved': 'ثبت شد؛ فقط روی دستگاه خودت می‌ماند.',
    'fin.balance': 'مانده‌ی ماه', 'fin.budget': 'بودجه‌ی ماهانه', 'fin.search': 'جست‌وجو', 'fin.export': 'خروجی فایل',
    'fin.private': 'داده‌ی مالی تو محلی و خصوصی است.', 'fin.catFood': 'خوراک', 'fin.catHome': 'خانه', 'fin.catWork': 'حقوق',
  };
  const tabs = [
    { id: 'tab_fin_home', labelKey: 'fin.entries', pageId: 'page_fin_home', icon: 'home' },
    { id: 'tab_fin_report', labelKey: 'fin.report', pageId: 'page_fin_report', icon: 'receipt' },
  ];
  const pages = [
    page('page_fin_home', 'خرج و درآمد', 'fin.entries', column('root_fin_home', [
      titleBar('tb_fin', 'fin.title'),
      text('fin_private', 'fin.private', { fontSize: 'sm', color: 'inkSoft' }),
      node('fin_form', 'Form', { submitLabelKey: 'fin.add', submitWorkflowId: 'wf_fin_add' }, [
        node('fin_kind_field', 'Select', { labelKey: 'fin.kind', stateKey: 'finKind', options: [
          { value: 'expense', labelKey: 'fin.kindExpense' }, { value: 'income', labelKey: 'fin.kindIncome' },
        ] }),
        node('fin_cat_field', 'Select', { labelKey: 'fin.category', stateKey: 'finCategory', options: [
          { value: 'خوراک', labelKey: 'fin.catFood' }, { value: 'خانه', labelKey: 'fin.catHome' }, { value: 'حقوق', labelKey: 'fin.catWork' },
        ] }),
        node('fin_amount_field', 'NumberField', { labelKey: 'fin.amount', stateKey: 'finAmount', min: 0, max: 1000000000 }),
        node('fin_date_field', 'DateField', { labelKey: 'fin.date', stateKey: 'finDate', calendar: 'jalali' }),
        node('fin_note_field', 'TextField', { labelKey: 'fin.note', stateKey: 'finNote', keyboard: 'text' }),
      ]),
      text('fin_saved_text', 'fin.saved', { visibleWhen: { state: 'finSaved', equals: true } }),
      bottomNav('nav_fin_home', tabs),
    ])),
    page('page_fin_report', 'گزارش ماه', 'fin.report', column('root_fin_report', [
      titleBar('tb_fin_report', 'fin.report'),
      node('fin_chart', 'Chart', { titleKey: 'fin.report', chartType: 'bar', values: [12, 40, 72, 30] }),
      node('fin_balance_card', 'Card', { title: 'مانده' }, [text('fin_balance', 'fin.balance'), text('fin_budget', 'fin.budget')]),
      node('fin_search_field', 'TextField', { labelKey: 'fin.search', stateKey: 'finSearch', keyboard: 'text' }),
      button('fin_export_btn', 'fin.export', { action: 'run', workflowId: 'wf_fin_export' }),
      bottomNav('nav_fin_report', tabs),
    ])),
  ];
  const workflows: Workflow[] = [
    { id: 'wf_fin_add', title: 'ثبت خرج و درآمد', trigger: 'submit', sourceId: null, steps: [
      { op: 'state.set', params: { name: 'finSaved', value: true } },
      { op: 'toast', params: { messageKey: 'fin.saved' } },
    ] },
    { id: 'wf_fin_export', title: 'خروجی گزارش', trigger: 'tap', sourceId: 'fin_export_btn', steps: [
      { op: 'toast', params: { messageKey: 'fin.private' } },
    ] },
  ];
  return buildTemplate({
    id: 'finance', nameFa: 'مالی شخصی', nameEn: 'Andia Money', packageSuffix: 'money',
    startPageId: 'page_fin_home', pages, tables: [], workflows,
    appState: [
      state('st_fin_kind', 'finKind', 'string', 'expense'), state('st_fin_cat', 'finCategory', 'string', 'خوراک'),
      state('st_fin_amount', 'finAmount', 'number', 0), state('st_fin_date', 'finDate', 'string', '1405/01/01'),
      state('st_fin_note', 'finNote', 'string', ''), state('st_fin_saved', 'finSaved', 'bool', false),
      state('st_fin_search', 'finSearch', 'string', ''),
    ],
    strings, tabs,
  });
}
