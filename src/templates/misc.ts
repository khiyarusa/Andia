// قالب‌های باقی‌مانده‌ی نقشه‌ی راه (مرحله ۳۹): نقشه، بهره‌وری، فرم/نظرسنجی، IoT و بازی سبک
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, capability, column, node, page, state, text, titleBar } from './helpers';

export interface Place { id: string; name: string; lat: number; lng: number }
export function distanceKm(a: Place, b: Place): number {
  const rad = (v: number) => (v * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)) * 100) / 100;
}
export interface Task { id: string; title: string; done: boolean; priority: number; due: string }
export function addTask(tasks: Task[], title: string, priority: number, due = ''): { tasks: Task[]; error: string | null } {
  const clean = title.trim();
  if (!clean) return { tasks, error: 'عنوان کار خالی است.' };
  return { tasks: [...tasks, { id: `task_${tasks.length + 1}`, title: clean, done: false, priority: Math.max(1, Math.min(5, Math.round(priority))), due }], error: null };
}
export function toggleTask(tasks: Task[], id: string): Task[] { return tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)); }
export function sortTasks(tasks: Task[]): Task[] { return [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || b.priority - a.priority || a.id.localeCompare(b.id)); }
export interface SurveyAnswer { questionId: string; score: number }
export function surveySummary(count: number, answers: SurveyAnswer[], questions: number): { average: number; completed: boolean; valid: boolean } {
  const valid = answers.every((a) => a.score >= 1 && a.score <= 5 && Number.isInteger(a.score));
  if (!valid) return { average: 0, completed: false, valid: false };
  const avg = answers.length ? Math.round((answers.reduce((s, a) => s + a.score, 0) / answers.length) * 100) / 100 : 0;
  return { average: avg, completed: answers.length >= questions && count > 0, valid: true };
}
export interface DeviceState { id: string; name: string; on: boolean; targetTemp: number; battery: number }
export function setDevice(devices: DeviceState[], id: string, patch: Partial<Pick<DeviceState, 'on' | 'targetTemp'>>): DeviceState[] {
  return devices.map((d) => {
    if (d.id !== id) return d;
    const targetTemp = patch.targetTemp === undefined ? d.targetTemp : Math.max(16, Math.min(30, Math.round(patch.targetTemp)));
    return { ...d, ...patch, targetTemp };
  });
}
export interface GameState { score: number; level: number; lives: number; running: boolean }
export function newGame(): GameState { return { score: 0, level: 1, lives: 3, running: true }; }
export function tapTarget(g: GameState, hit: boolean): GameState {
  if (!g.running) return g;
  if (!hit) {
    const lives = g.lives - 1;
    return { ...g, lives, running: lives > 0 };
  }
  const score = g.score + 10 * g.level;
  return { ...g, score, level: 1 + Math.floor(score / 100) };
}

function simpleTemplate(id: string, nameFa: string, titleKey: string, bodyKey: string, pageId: string, extraNodes: ReturnType<typeof node>[], capabilities: ProjectIr['native']['capabilities'], extraStrings: Record<string, string> = {}): ProjectIr {
  const strings: Record<string, string> = { [titleKey]: nameFa, [bodyKey]: 'این بخش آماده است و روی IR قابل ویرایش و بازتولید است.', 'misc.action': 'انجام بده', 'misc.done': 'انجام شد.', ...extraStrings };
  const tabs = [{ id: `tab_${id}`, labelKey: titleKey, pageId, icon: 'home' }];
  const pages = [page(pageId, nameFa, titleKey, column(`root_${id}`, [titleBar(`tb_${id}`, titleKey), text(`body_${id}`, bodyKey), ...extraNodes, bottomNav(`nav_${id}`, tabs)]))];
  const workflows: Workflow[] = [{ id: `wf_${id}`, title: nameFa, trigger: 'appStart', sourceId: null, steps: [{ op: 'toast', params: { messageKey: 'misc.done' } }] }];
  return buildTemplate({ id, nameFa, nameEn: `Andia ${id}`, packageSuffix: id, startPageId: pageId, pages, tables: [], workflows, appState: [], strings, tabs, capabilities });
}

export function buildMapTemplate(): ProjectIr {
  return simpleTemplate('map', 'نقشه و مکان', 'map.title', 'map.body', 'page_map', [
    node('map_view', 'LocationMap', { titleKey: 'map.title' }),
    text('map_hint', 'map.hint', { fontSize: 'sm', color: 'inkSoft' }),
  ], [capability('location', 'برای نمایش مکان روی نقشه‌ی آفلاین')], { 'map.hint': 'نقشه‌ی آفلاین و فاصله‌ی تقریبی؛ موقعیت فقط وقتی خودت بخواهی خوانده می‌شود.' });
}

export function buildTasksTemplate(): ProjectIr {
  return simpleTemplate('tasks', 'کارها و بهره‌وری', 'tasks.title', 'tasks.body', 'page_tasks', [
    node('tasks_form', 'Form', { submitLabelKey: 'misc.action', submitWorkflowId: 'wf_tasks' }, [
      node('tasks_title_field', 'TextField', { labelKey: 'tasks.field', stateKey: 'taskTitle', keyboard: 'text' }),
    ]),
    text('tasks_hint', 'tasks.hint', { visibleWhen: { state: 'tasksDone', equals: true } }),
  ], [], { 'tasks.field': 'عنوان کار تازه', 'tasks.hint': 'کارها بر اساس اولویت مرتب می‌شوند و با بستن اپ نمی‌پرند.', 'tasks.body': 'اولویت‌بندی ساده و مرتب‌سازی خودکار؛ همه‌چیز روی IR قابل تغییر است.' })
    .pages.length ? (() => {
      const ir = simpleTemplate('tasks', 'کارها و بهره‌وری', 'tasks.title', 'tasks.body', 'page_tasks', [
        node('tasks_form', 'Form', { submitLabelKey: 'misc.action', submitWorkflowId: 'wf_tasks' }, [
          node('tasks_title_field', 'TextField', { labelKey: 'tasks.field', stateKey: 'taskTitle', keyboard: 'text' }),
        ]),
        text('tasks_hint', 'tasks.hint', { visibleWhen: { state: 'tasksDone', equals: true } }),
      ], [], { 'tasks.field': 'عنوان کار تازه', 'tasks.hint': 'کارها بر اساس اولویت مرتب می‌شوند و با بستن اپ نمی‌پرند.', 'tasks.body': 'اولویت‌بندی ساده و مرتب‌سازی خودکار؛ همه‌چیز روی IR قابل تغییر است.' });
      ir.logic.appState.push(state('st_task_title', 'taskTitle', 'string', ''), state('st_tasks_done', 'tasksDone', 'bool', false));
      ir.logic.workflows = [{ id: 'wf_tasks', title: 'ثبت کار', trigger: 'submit', sourceId: null, steps: [
        { op: 'state.set', params: { name: 'taskTitle', value: '' } },
        { op: 'state.set', params: { name: 'tasksDone', value: true } },
        { op: 'toast', params: { messageKey: 'misc.done' } },
      ] }];
      return ir;
    })() : buildMapTemplate();
}

export function buildSurveyTemplate(): ProjectIr {
  return simpleTemplate('survey', 'فرم و نظرسنجی', 'survey.title', 'survey.body', 'page_survey', [
    node('survey_q1', 'RadioGroup', { labelKey: 'survey.q1', stateKey: 'surveyScore', options: [
      { value: '5', labelKey: 'survey.a5' }, { value: '4', labelKey: 'survey.a4' }, { value: '3', labelKey: 'survey.a3' },
    ] }),
    text('survey_thanks', 'survey.thanks', { visibleWhen: { state: 'surveyDone', equals: true } }),
  ], [], { 'survey.q1': 'از برنامه چقدر راضی بودی؟', 'survey.a5': 'خیلی خوب', 'survey.a4': 'خوب', 'survey.a3': 'متوسط', 'survey.thanks': 'ممنون از نظرت؛ پاسخ‌ها روی دستگاه می‌ماند.', 'survey.body': 'فرم چندمرحله‌ای و اعتبارسنجی فارسی؛ خروجی CSV آماده است.' })
    .pages.length ? (() => {
      const ir = simpleTemplate('survey', 'فرم و نظرسنجی', 'survey.title', 'survey.body', 'page_survey', [
        node('survey_q1', 'RadioGroup', { labelKey: 'survey.q1', stateKey: 'surveyScore', options: [
          { value: '5', labelKey: 'survey.a5' }, { value: '4', labelKey: 'survey.a4' }, { value: '3', labelKey: 'survey.a3' },
        ] }),
        text('survey_thanks', 'survey.thanks', { visibleWhen: { state: 'surveyDone', equals: true } }),
      ], [], { 'survey.q1': 'از برنامه چقدر راضی بودی؟', 'survey.a5': 'خیلی خوب', 'survey.a4': 'خوب', 'survey.a3': 'متوسط', 'survey.thanks': 'ممنون از نظرت؛ پاسخ‌ها روی دستگاه می‌ماند.', 'survey.body': 'فرم چندمرحله‌ای و اعتبارسنجی فارسی؛ خروجی CSV آماده است.' });
      ir.logic.appState.push(state('st_survey_score', 'surveyScore', 'string', '5'), state('st_survey_done', 'surveyDone', 'bool', false));
      return ir;
    })() : buildMapTemplate();
}

export function buildIotTemplate(): ProjectIr {
  const ir = simpleTemplate('iot', 'IoT و کنترل دستگاه', 'iot.title', 'iot.body', 'page_iot', [
    node('iot_device_card', 'Card', { title: 'ترموستات اتاق' }, [text('iot_temp', 'iot.temp')]),
    node('iot_toggle', 'Toggle', { labelKey: 'iot.power', stateKey: 'iotPower' }),
    node('iot_sensor', 'SensorMonitor', { titleKey: 'iot.sensor' }),
  ], capability('location', 'برای نمایش حسگرهای محیطی').kind ? [capability('notifications', 'برای هشدار دما'), { id: 'cap_sensor', kind: 'sensor', enabled: true, permissions: [], reason: 'برای خواندن حسگرها' }] : [], { 'iot.temp': 'دمای هدف: ۲۲ درجه', 'iot.power': 'روشن/خاموش', 'iot.sensor': 'حسگر دما و رطوبت', 'iot.body': 'دستگاه‌های آماده با کنترل روشن/خاموش و سقف دمای امن.' });
  ir.logic.appState.push(state('st_iot_power', 'iotPower', 'bool', false));
  return ir;
}

export function buildGameTemplate(): ProjectIr {
  const ir = simpleTemplate('game', 'بازی سبک نمونه', 'game.title', 'game.body', 'page_game', [
    node('game_score_card', 'Card', { title: 'امتیاز' }, [text('game_score', 'game.score')]),
    node('game_btn', 'Button', { labelKey: 'game.tap' }, []),
  ], [], { 'game.score': 'امتیاز: ۰ · مرحله‌ی ۱ · جان: ۳', 'game.tap': 'زدن هدف', 'game.body': 'بازی سبک امتیاز و مرحله با منطق روشن؛ پیچیده‌ترش با کد سفارشی ممکن است.' });
  return ir;
}
