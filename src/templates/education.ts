// قالب آموزش و محتوا (مرحله ۳۴)
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, button, column, node, page, state, text, titleBar } from './helpers';

export interface Lesson { id: string; title: string; body: string; durationMin: number; media?: 'video' | 'audio' | 'text' }
export interface QQuestion { id: string; prompt: string; options: string[]; correct: number }

export const LESSONS: Lesson[] = [
  { id: 'l1', title: 'شروع آرام', body: 'در این درس با ساختار برنامه و اولین صفحه آشنا می‌شوی.', durationMin: 6, media: 'video' },
  { id: 'l2', title: 'داده و فرم', body: 'یاد می‌گیری داده‌ی فارسی را در جدول و فرم نگه داری.', durationMin: 8, media: 'text' },
  { id: 'l3', title: 'تمرین کوتاه', body: 'سه پرسش کوتاه برای مرور آموخته‌ها؛ هر وقت خواستی دوباره امتحان کن.', durationMin: 5, media: 'audio' },
];
export const QUIZ: QQuestion[] = [
  { id: 'q1', prompt: 'اولین قدم ساخت برنامه چیست؟', options: ['انتخاب قالب و صفحه', 'خرید سرور', 'نوشتن WebView'], correct: 0 },
  { id: 'q2', prompt: 'پیشرفت درس کجا ذخیره می‌شود؟', options: ['فقط در حافظه', 'روی دستگاه و بعد از بستن می‌ماند', 'نهان'], correct: 1 },
];

export interface Progress { completed: string[]; bookmarks: string[]; lastLessonId: string | null }
export function emptyProgress(): Progress { return { completed: [], bookmarks: [], lastLessonId: null }; }
export function markLessonDone(p: Progress, id: string): Progress {
  return { ...p, completed: Array.from(new Set([...p.completed, id])), lastLessonId: id };
}
export function toggleBookmark(p: Progress, id: string): Progress {
  const has = p.bookmarks.includes(id);
  return { ...p, bookmarks: has ? p.bookmarks.filter((b) => b !== id) : [...p.bookmarks, id] };
}
export function progressPercent(p: Progress, total = LESSONS.length): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((p.completed.filter((id) => LESSONS.some((l) => l.id === id)).length / total) * 100));
}
export function gradeQuiz(answers: Record<string, number>): { correct: number; total: number; passed: boolean; review: { id: string; correct: number; given: number | null }[] } {
  const review = QUIZ.map((q) => ({ id: q.id, correct: q.correct, given: answers[q.id] ?? null }));
  const correct = review.filter((r) => r.given === r.correct).length;
  return { correct, total: QUIZ.length, passed: correct === QUIZ.length, review };
}
export function continueLesson(p: Progress): Lesson {
  return LESSONS.find((l) => l.id === p.lastLessonId) ?? LESSONS.find((l) => !p.completed.includes(l.id)) ?? LESSONS[0];
}

export function buildEducationTemplate(): ProjectIr {
  const strings: Record<string, string> = {
    'edu.title': 'آموزش آرام', 'edu.courses': 'درس‌ها', 'edu.lesson': 'درس', 'edu.quiz': 'آزمون کوتاه',
    'edu.progress': 'پیشرفت', 'edu.start': 'شروع درس', 'edu.next': 'درس بعد', 'edu.bookmark': 'نشانه‌گذاری',
    'edu.body1': 'در این درس با ساختار برنامه و اولین صفحه آشنا می‌شوی.', 'edu.body2': 'یاد می‌گیری داده‌ی فارسی را در جدول و فرم نگه داری.',
    'edu.body3': 'سه پرسش کوتاه برای مرور آموخته‌ها.', 'edu.continue': 'ادامه از جای قبلی', 'edu.q1': 'اولین قدم ساخت برنامه چیست؟',
    'edu.a1': 'انتخاب قالب و صفحه', 'edu.b1': 'خرید سرور', 'edu.c1': 'نوشتن WebView', 'edu.submit': 'مرور پاسخ‌ها',
    'edu.done': 'درس تمام شد؛ پیشرفتت ذخیره شد.', 'edu.offline': 'همه‌ی محتوا روی دستگاه است و بدون اینترنت کار می‌کند.',
  };
  const tabs = [
    { id: 'tab_edu_courses', labelKey: 'edu.courses', pageId: 'page_courses', icon: 'home' },
    { id: 'tab_edu_lesson', labelKey: 'edu.lesson', pageId: 'page_lesson', icon: 'shop' },
    { id: 'tab_edu_quiz', labelKey: 'edu.quiz', pageId: 'page_quiz', icon: 'check' },
  ];
  const pages = [
    page('page_courses', 'درس‌ها', 'edu.courses', column('root_courses', [
      titleBar('tb_edu', 'edu.title'),
      text('edu_offline', 'edu.offline', { fontSize: 'sm', color: 'inkSoft' }),
      node('edu_progress_card', 'Card', { title: 'پیشرفت تو' }, [text('edu_progress_text', 'edu.progress')]),
      ...LESSONS.map((l, i) => node(`edu_lesson_${i}`, 'Card', { title: l.title, subtitle: `${l.durationMin} دقیقه` }, [
        text(`edu_lesson_body_${i}`, `edu.body${i + 1}`),
        button(`edu_start_${i}`, 'edu.start', { action: 'navigate', pageId: 'page_lesson' }),
      ])),
      bottomNav('nav_edu', tabs),
    ])),
    page('page_lesson', 'درس', 'edu.lesson', column('root_lesson', [
      titleBar('tb_lesson', 'edu.lesson'),
      node('edu_video', 'Video', { titleKey: 'edu.body1' }),
      node('edu_audio', 'Audio', { titleKey: 'edu.body3' }),
      text('edu_lesson_b2', 'edu.body2', { fontSize: 'md' }),
      button('edu_done_btn', 'edu.next', { action: 'run', workflowId: 'wf_edu_done' }),
      button('edu_bookmark_btn', 'edu.bookmark', { action: 'run', workflowId: 'wf_edu_bookmark' }),
      text('edu_done_text', 'edu.done', { visibleWhen: { state: 'eduDone', equals: true } }),
      bottomNav('nav_lesson', tabs),
    ])),
    page('page_quiz', 'آزمون کوتاه', 'edu.quiz', column('root_quiz', [
      titleBar('tb_quiz', 'edu.quiz'),
      node('edu_q1', 'RadioGroup', { labelKey: 'edu.q1', stateKey: 'eduAnswer', options: [
        { value: '0', labelKey: 'edu.a1' }, { value: '1', labelKey: 'edu.b1' }, { value: '2', labelKey: 'edu.c1' },
      ] }),
      button('edu_submit_quiz', 'edu.submit', { action: 'run', workflowId: 'wf_edu_quiz' }),
      node('edu_quiz_result', 'Banner', { textKey: 'edu.done', tone: 'success', visibleWhen: { state: 'eduDone', equals: true } }),
      bottomNav('nav_quiz', tabs),
    ])),
  ];
  const workflows: Workflow[] = [
    { id: 'wf_edu_done', title: 'پایان درس', trigger: 'tap', sourceId: 'edu_done_btn', steps: [
      { op: 'state.set', params: { name: 'eduDone', value: true } },
      { op: 'toast', params: { messageKey: 'edu.done' } },
    ] },
    { id: 'wf_edu_bookmark', title: 'نشانه‌گذاری', trigger: 'tap', sourceId: 'edu_bookmark_btn', steps: [
      { op: 'toast', params: { messageKey: 'edu.offline' } },
    ] },
    { id: 'wf_edu_quiz', title: 'مرور آزمون', trigger: 'tap', sourceId: 'edu_submit_quiz', steps: [
      { op: 'state.set', params: { name: 'eduDone', value: true } },
      { op: 'toast', params: { messageKey: 'edu.done' } },
    ] },
  ];
  return buildTemplate({
    id: 'education', nameFa: 'آموزش آرام', nameEn: 'Andia Learn', packageSuffix: 'learn',
    startPageId: 'page_courses', pages, tables: [], workflows,
    appState: [state('st_edu_done', 'eduDone', 'bool', false), state('st_edu_answer', 'eduAnswer', 'string', '0')],
    strings, tabs,
  });
}
