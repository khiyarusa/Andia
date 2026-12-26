// قالب سلامت و عادت (مرحله ۳۶)
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, button, column, node, page, state, text, titleBar } from './helpers';

export interface HabitLog { day: string; value: number; goal: number }
export function logHabit(logs: HabitLog[], entry: HabitLog): HabitLog[] {
  const safe = { ...entry, value: Math.max(0, Math.min(100000, Math.round(entry.value))), goal: Math.max(1, Math.round(entry.goal)) };
  const idx = logs.findIndex((l) => l.day === safe.day);
  if (idx >= 0) { const next = [...logs]; next[idx] = safe; return next; }
  return [...logs, safe].sort((a, b) => a.day.localeCompare(b.day));
}
export function streakDays(logs: HabitLog[], today: string): number {
  const done = new Set(logs.filter((l) => l.value >= l.goal).map((l) => l.day));
  const [y, m, d] = today.split('/').map(Number);
  let cursor = Date.UTC(y, m - 1, d);
  let streak = 0;
  for (let i = 0; i < 4000; i += 1) {
    const date = new Date(cursor);
    const key = `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(date.getUTCDate()).padStart(2, '0')}`;
    if (!done.has(key)) break;
    streak += 1;
    cursor -= 86400000;
  }
  return streak;
}
export function trendPoints(logs: HabitLog[]): { label: string; value: number }[] {
  return [...logs].sort((a, b) => a.day.localeCompare(b.day)).map((l) => ({ label: l.day, value: l.goal > 0 ? Math.round((l.value / l.goal) * 100) : 0 }));
}
export function healthReport(logs: HabitLog[]): string {
  const total = logs.length;
  const avg = total ? Math.round(logs.reduce((s, l) => s + l.value, 0) / total) : 0;
  return `گزارش سلامت (محلی و خصوصی)\nروزهای ثبت‌شده: ${total}\nمیانگین: ${avg}\n` + logs.map((l) => `${l.day}: ${l.value}/${l.goal}`).join('\n');
}

export function buildHealthTemplate(): ProjectIr {
  const strings: Record<string, string> = {
    'hl.title': 'سلامت و عادت', 'hl.today': 'ثبت امروز', 'hl.chart': 'نمودار روند', 'hl.remind': 'یادآوری',
    'hl.goal': 'هدف روزانه', 'hl.value': 'مقدار امروز', 'hl.save': 'ثبت کن', 'hl.saved': 'ثبت شد؛ پیشرفتت روی همین دستگاه می‌ماند.',
    'hl.private': 'داده‌ی سلامتت فقط روی دستگاه خودت است و جایی فرستاده نمی‌شود.', 'hl.streak': 'زنجیره‌ی روزها',
    'hl.report': 'گزارش ساده', 'hl.habit': 'نوشیدن آب', 'hl.remindText': 'یادآوری هر روز ساعت ۹ صبح',
  };
  const tabs = [
    { id: 'tab_hl_today', labelKey: 'hl.today', pageId: 'page_today', icon: 'home' },
    { id: 'tab_hl_chart', labelKey: 'hl.chart', pageId: 'page_trend', icon: 'shop' },
    { id: 'tab_hl_remind', labelKey: 'hl.remind', pageId: 'page_remind', icon: 'receipt' },
  ];
  const pages = [
    page('page_today', 'ثبت امروز', 'hl.today', column('root_today', [
      titleBar('tb_hl', 'hl.title'),
      text('hl_private', 'hl.private', { fontSize: 'sm', color: 'inkSoft' }),
      text('hl_habit', 'hl.habit', { weight: 'bold' }),
      node('hl_form', 'Form', { submitLabelKey: 'hl.save', submitWorkflowId: 'wf_hl_save' }, [
        node('hl_goal_field', 'NumberField', { labelKey: 'hl.goal', stateKey: 'hlGoal', min: 1, max: 100000 }),
        node('hl_value_field', 'NumberField', { labelKey: 'hl.value', stateKey: 'hlValue', min: 0, max: 100000 }),
      ]),
      text('hl_saved_text', 'hl.saved', { visibleWhen: { state: 'hlSaved', equals: true } }),
      bottomNav('nav_hl', tabs),
    ])),
    page('page_trend', 'نمودار روند', 'hl.chart', column('root_trend', [
      titleBar('tb_trend', 'hl.chart'),
      node('hl_chart', 'Chart', { titleKey: 'hl.chart', chartType: 'line', values: [40, 65, 80, 95] }),
      node('hl_streak_card', 'Card', { title: 'زنجیره' }, [text('hl_streak', 'hl.streak')]),
      text('hl_report', 'hl.report'),
      bottomNav('nav_trend', tabs),
    ])),
    page('page_remind', 'یادآوری', 'hl.remind', column('root_remind', [
      titleBar('tb_remind', 'hl.remind'),
      node('hl_notif', 'NotificationPanel', { titleKey: 'hl.remindText' }),
      button('hl_remind_btn', 'hl.remind', { action: 'run', workflowId: 'wf_hl_remind' }),
      bottomNav('nav_remind', tabs),
    ])),
  ];
  const workflows: Workflow[] = [
    { id: 'wf_hl_save', title: 'ثبت عادت', trigger: 'submit', sourceId: null, steps: [
      { op: 'state.set', params: { name: 'hlSaved', value: true } },
      { op: 'toast', params: { messageKey: 'hl.saved' } },
    ] },
    { id: 'wf_hl_remind', title: 'یادآوری روزانه', trigger: 'tap', sourceId: 'hl_remind_btn', steps: [
      { op: 'toast', params: { messageKey: 'hl.remindText' } },
    ] },
  ];
  return buildTemplate({
    id: 'health', nameFa: 'سلامت و عادت', nameEn: 'Andia Habit', packageSuffix: 'habit',
    startPageId: 'page_today', pages, tables: [], workflows,
    appState: [state('st_hl_goal', 'hlGoal', 'number', 8), state('st_hl_value', 'hlValue', 'number', 5), state('st_hl_saved', 'hlSaved', 'bool', false)],
    strings, tabs,
    capabilities: [
      { id: 'cap_notifications', kind: 'notifications', enabled: true, permissions: ['android.permission.POST_NOTIFICATIONS'], reason: 'برای یادآوری روزانه‌ی عادت' },
    ],
  });
}
