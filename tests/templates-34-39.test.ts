// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { validateIr } from '../src/ir/validate';
import { buildEducationTemplate, emptyProgress, gradeQuiz, markLessonDone, progressPercent, QUIZ, continueLesson, toggleBookmark } from '../src/templates/education';
import { buildChatTemplate, createChatState, enqueueMessage, flushOutbox, markRead, deleteMessage, badNetworkFlush } from '../src/templates/chat';
import { buildHealthTemplate, logHabit, streakDays, trendPoints, healthReport } from '../src/templates/health';
import { buildFinanceTemplate, addEntry, report, budgetRemaining, searchEntries, financeCsv, FINANCE_CATEGORIES } from '../src/templates/finance';
import { buildMediaTemplate, MEDIA_CATALOG, cachePut, cacheTouch, createCache, filterMedia, safeOpenItem, toggleFavorite } from '../src/templates/media';
import { buildMapTemplate, buildTasksTemplate, buildSurveyTemplate, buildIotTemplate, buildGameTemplate, addTask, distanceKm, newGame, setDevice, sortTasks, surveySummary, tapTarget, toggleTask } from '../src/templates/misc';
import { summaryOf } from '../src/templates/helpers';

describe('قالب آموزش (مرحله ۳۴)', () => {
  it('IR معتبر و پیشرفت پایدار و آزمون با مرور پاسخ', () => {
    const ir = buildEducationTemplate();
    expect(validateIr(ir)).toEqual([]);
    expect(summaryOf(ir).pages).toBeGreaterThanOrEqual(3);
    let p = emptyProgress();
    p = markLessonDone(p, 'l1');
    expect(progressPercent(p)).toBe(33);
    p = toggleBookmark(p, 'l2');
    expect(p.bookmarks).toEqual(['l2']);
    expect(toggleBookmark(p, 'l2').bookmarks).toEqual([]);
    expect(continueLesson(p).id).toBe('l1');
    const good = gradeQuiz(Object.fromEntries(QUIZ.map((q) => [q.id, q.correct])));
    expect(good.passed).toBe(true);
    expect(good.review).toHaveLength(QUIZ.length);
    expect(gradeQuiz({ q1: 2 }).passed).toBe(false);
    expect(progressPercent({ ...p, completed: Array(100).fill('l1') }, 0)).toBe(0);
  });
  it('ویژگی‌محور: ۵۱۲ پیشرفت/پاسخ تصادفی سازگار است', () => {
    for (let i = 0; i < 512; i += 1) {
      const p = { completed: ['l1', 'l2', 'l3'].slice(0, i % 4), bookmarks: i % 2 ? ['l1'] : [], lastLessonId: i % 3 ? 'l2' : null };
      const pct = progressPercent(p);
      expect(pct).toBeGreaterThanOrEqual(0);
      expect(pct).toBeLessThanOrEqual(100);
      const answers = Object.fromEntries(QUIZ.map((q) => [q.id, (i % 4) === q.correct ? q.correct : (i % 4)]));
      const res = gradeQuiz(answers);
      expect(res.review).toHaveLength(QUIZ.length);
      expect(res.correct).toBeLessThanOrEqual(QUIZ.length);
      expect(continueLesson(p)).toBeTruthy();
    }
  });
});

describe('قالب چت (مرحله ۳۵)', () => {
  it('IR معتبر، صف آفلاین، جلوگیری از تکرار و وضعیت خوانده‌شدن', () => {
    const ir = buildChatTemplate();
    expect(validateIr(ir)).toEqual([]);
    let s = createChatState();
    const first = enqueueMessage(s, 'c1', 'سلام', 1000);
    expect(first.rejected).toBeNull();
    expect(first.messages).toHaveLength(1);
    s = { messages: first.messages, outbox: first.outbox, seq: first.seq };
    const dup = enqueueMessage(s, 'c1', 'سلام', 2000);
    expect(dup.rejected).toContain('چند لحظه');
    const offline = flushOutbox(s, false);
    expect(offline.sent).toBe(0);
    expect(offline.outbox).toHaveLength(1);
    const online = flushOutbox(s, true);
    expect(online.sent).toBe(1);
    expect(online.messages[0].status).toBe('sent');
    expect(online.outbox).toHaveLength(0);
    expect(deleteMessage(online, online.messages[0].id).messages).toHaveLength(0);
    expect(enqueueMessage(s, 'c1', '   ').rejected).toContain('خالی');
    const failed = badNetworkFlush(s);
    expect(failed.outbox).toHaveLength(1);
    expect(failed.messages[0].status).toBe('failed');
    expect(markRead({ ...s, messages: [{ id: 'x', conversationId: 'c', text: 'a', author: 'them', status: 'sent', createdAtMs: 1 }] }, 'c').messages[0].status).toBe('read');
  });
  it('ویژگی‌محور: ۵۱۲ پیام و قطع/وصل شبکه بی‌تکرار و بی‌گم‌شدن', () => {
    for (let i = 0; i < 512; i += 1) {
      let s = createChatState();
      const text = `پیام ${i % 37}`;
      for (let k = 0; k < 4; k += 1) {
        const r = enqueueMessage(s, `c${i % 3}`, text, 1000 + i + k * 10);
        if (k === 0) {
          expect(r.rejected).toBeNull();
          s = { messages: r.messages, outbox: r.outbox, seq: r.seq };
        } else {
          expect(r.rejected).not.toBeNull();
        }
      }
      const offline = flushOutbox(s, i % 2 === 1);
      if (i % 2 === 0) expect(offline.sent).toBe(0);
      else {
        expect(offline.sent).toBe(1);
        expect(offline.outbox).toHaveLength(0);
        expect(offline.messages).toHaveLength(1);
      }
    }
  });
});

describe('قالب سلامت (مرحله ۳۶)', () => {
  it('IR معتبر، زنجیره‌ی روزها، نمودار کم/زیاد و گزارش خصوصی', () => {
    const ir = buildHealthTemplate();
    expect(validateIr(ir)).toEqual([]);
    let logs = [] as ReturnType<typeof logHabit>;
    logs = logHabit(logs, { day: '1405/01/01', value: 8, goal: 8 });
    logs = logHabit(logs, { day: '1405/01/02', value: 10, goal: 8 });
    expect(logs).toHaveLength(2);
    expect(streakDays(logs, '1405/01/02')).toBe(2);
    expect(streakDays(logs, '1405/01/04')).toBe(0);
    expect(trendPoints(logs)[1].value).toBe(125);
    expect(healthReport(logs)).toContain('میانگین');
    expect(trendPoints([])).toEqual([]);
    expect(logHabit(logs, { day: '1405/01/01', value: -5, goal: 0 })[0].value).toBe(0);
  });
  it('ویژگی‌محور: ۵۱۲ ثبت عادت و نمودار در داده‌ی کم و زیاد', () => {
    for (let i = 0; i < 512; i += 1) {
      const count = i % 9;
      const logs = Array.from({ length: count }, (_, k) => ({ day: `1405/01/${String(k + 1).padStart(2, '0')}`, value: (i + k) % 20, goal: 1 + (i % 10) }));
      const points = trendPoints(logs);
      expect(points).toHaveLength(count);
      expect(points.every((p) => Number.isFinite(p.value))).toBe(true);
      const streak = streakDays(logs, '1405/01/01');
      expect(streak).toBeGreaterThanOrEqual(0);
      expect(streak).toBeLessThanOrEqual(count);
      const next = logs.filter((l) => l.day !== '1405/02/01');
      const entered = logHabit(next, { day: '1405/02/01', value: i % 50, goal: 5 });
      expect(entered.filter((l) => l.day === '1405/02/01')).toHaveLength(1);
    }
  });
});

describe('قالب مالی (مرحله ۳۷)', () => {
  it('IR معتبر، جمع/مانده، بودجه، جست‌وجو و CSV', () => {
    const ir = buildFinanceTemplate();
    expect(validateIr(ir)).toEqual([]);
    let entries = [] as ReturnType<typeof addEntry>['entries'];
    for (const e of [
      { kind: 'income' as const, category: 'حقوق', amount: 10000000, date: '1405/01/01', note: 'حقوق فروردین' },
      { kind: 'expense' as const, category: 'خوراک', amount: 1200000, date: '1405/01/03', note: 'خرید هفتگی' },
      { kind: 'expense' as const, category: 'خانه', amount: 3000000, date: '1405/02/01', note: 'اجاره' },
    ]) {
      const r = addEntry(entries, e);
      expect(r.error).toBeNull();
      entries = r.entries;
    }
    const jan = report(entries, '1405/01');
    expect(jan.income).toBe(10000000);
    expect(jan.expense).toBe(1200000);
    expect(jan.balance).toBe(8800000);
    expect(jan.byCategory[0].category).toBe('خوراک');
    expect(budgetRemaining(entries, '1405/01', 2000000)).toBe(800000);
    expect(searchEntries(entries, 'هفتگی')).toHaveLength(1);
    expect(financeCsv(entries)).toContain('"خرید هفتگی"');
    expect(addEntry(entries, { kind: 'expense', category: 'خوراک', amount: -1, date: '1405/01/01', note: '' }).error).not.toBeNull();
    expect(addEntry(entries, { kind: 'expense', category: 'نامعلوم', amount: 5, date: '1405/01/01', note: '' }).error).not.toBeNull();
    expect(addEntry(entries, { kind: 'expense', category: 'خوراک', amount: 5, date: '2026-01-01', note: '' }).error).not.toBeNull();
    expect(FINANCE_CATEGORIES).toContain('خوراک');
  });
  it('ویژگی‌محور: ۵۱۲ ترکیب مبلغ مرزی و تاریخ و مانده', () => {
    for (let i = 0; i < 512; i += 1) {
      const entries = Array.from({ length: i % 7 }, (_, k) => ({
        id: `e${k}`,
        kind: k % 2 === 0 ? ('income' as const) : ('expense' as const),
        category: FINANCE_CATEGORIES[(i + k) % FINANCE_CATEGORIES.length],
        amount: (i * 97 + k * 13) % 1000000,
        date: `1405/${String(1 + ((i + k) % 12)).padStart(2, '0')}/01`,
        note: `یادداشت ${k}`,
      }));
      const month = `1405/${String(1 + (i % 12)).padStart(2, '0')}`;
      const rep = report(entries, month);
      expect(rep.balance).toBe(rep.income - rep.expense);
      expect(rep.income).toBeGreaterThanOrEqual(0);
      expect(rep.expense).toBeGreaterThanOrEqual(0);
      expect(budgetRemaining(entries, month, (i % 5) * 500000)).toBe((i % 5) * 500000 - rep.expense);
    }
  });
});

describe('قالب رسانه (مرحله ۳۸)', () => {
  it('IR معتبر، رسانه‌ی خراب بی‌کرش، فیلتر و کش LRU سقف‌دار', () => {
    const ir = buildMediaTemplate();
    expect(validateIr(ir)).toEqual([]);
    expect(validateIr(buildMediaTemplate())).toEqual([]);
    const broken = MEDIA_CATALOG.find((m) => m.broken)!;
    expect(safeOpenItem(broken).ok).toBe(false);
    expect(safeOpenItem(broken).message).toContain('خراب');
    expect(safeOpenItem(MEDIA_CATALOG[0]).ok).toBe(true);
    expect(filterMedia(MEDIA_CATALOG, 'باران', null, false)).toHaveLength(1);
    expect(filterMedia(MEDIA_CATALOG, '', null, true).every((m) => m.favorite)).toBe(true);
    expect(toggleFavorite(MEDIA_CATALOG, 'm1')[0].favorite).toBe(true);
    let cache = createCache(100);
    cache = cachePut(cache, 'a', 60);
    cache = cachePut(cache, 'b', 60);
    expect(cache.entries.a).toBeUndefined();
    expect(cache.bytes).toBeLessThanOrEqual(100);
    expect(cacheTouch(cache, 'missing')).toEqual(cache);
    expect(cacheTouch(cache, 'b').order.at(-1)).toBe('b');
    expect(cachePut(cache, 'c', 500).bytes).toBeLessThanOrEqual(100);
  });
  it('ویژگی‌محور: ۵۱۲ گالری و کش بدون عبور از سقف حافظه', () => {
    for (let i = 0; i < 512; i += 1) {
      let cache = createCache(100);
      for (let k = 0; k < 12; k += 1) cache = cachePut(cache, `k${k}`, (i * 7 + k * 11) % 80);
      expect(cache.bytes).toBeLessThanOrEqual(100);
      expect(cache.order.length).toBeLessThanOrEqual(12);
      expect(Object.values(cache.entries).reduce((s, n) => s + n, 0)).toBeLessThanOrEqual(100);
      const items = Array.from({ length: i % 20 }, (_, k) => ({ ...MEDIA_CATALOG[k % MEDIA_CATALOG.length], id: `m${k}`, broken: k % 7 === 0 }));
      expect(filterMedia(items, i % 2 ? 'باران' : '', null, false).length).toBeLessThanOrEqual(items.length);
      expect(items.every((item) => typeof safeOpenItem(item).ok === 'boolean')).toBe(true);
    }
  });
});

describe('قالب‌های باقی‌مانده‌ی نقشه‌ی راه (مرحله ۳۹)', () => {
  it('همه‌ی پنج قالب کامل و معتبرند و موتورهایشان درست کار می‌کنند', () => {
    for (const ir of [buildMapTemplate(), buildTasksTemplate(), buildSurveyTemplate(), buildIotTemplate(), buildGameTemplate()]) {
      expect(validateIr(ir), ir.app.nameEn).toEqual([]);
    }
    const a = { id: 'a', name: 'تهران', lat: 35.6892, lng: 51.389 };
    const b = { id: 'b', name: 'کرج', lat: 35.8400, lng: 50.9391 };
    expect(distanceKm(a, b)).toBeGreaterThan(30);
    expect(distanceKm(a, a)).toBe(0);
    let tasks = [] as ReturnType<typeof addTask>['tasks'];
    tasks = addTask(tasks, 'خرید', 2)!.tasks;
    tasks = addTask(tasks, 'پزشک', 5)!.tasks;
    expect(addTask(tasks, '  ', 1).error).not.toBeNull();
    expect(sortTasks(tasks)[0].title).toBe('پزشک');
    expect(toggleTask(tasks, tasks[0].id)[0].done).toBe(true);
    expect(surveySummary(1, [{ questionId: 'q', score: 4 }], 1)).toMatchObject({ average: 4, completed: true, valid: true });
    expect(surveySummary(1, [{ questionId: 'q', score: 9 }], 1).valid).toBe(false);
    expect(surveySummary(0, [], 1).completed).toBe(false);
    const device = { id: 'd', name: 'ترموستات', on: true, targetTemp: 22, battery: 80 };
    expect(setDevice([device], 'd', { targetTemp: 99 })[0].targetTemp).toBe(30);
    expect(setDevice([device], 'd', { on: false })[0].on).toBe(false);
    let g = newGame();
    g = tapTarget(g, true);
    expect(g.score).toBe(10);
    expect(tapTarget(g, false).lives).toBe(2);
    expect(tapTarget(tapTarget(tapTarget(g, false), false), false).running).toBe(false);
  });
  it('ویژگی‌محور: ۵۱۲ حالت بازی/کار/نظرسنجی/دستگاه/IoT', () => {
    for (let i = 0; i < 512; i += 1) {
      let g = newGame();
      for (let k = 0; k < i % 15; k += 1) g = tapTarget(g, k % 3 !== 0);
      expect(g.score).toBeGreaterThanOrEqual(0);
      expect(g.level).toBeGreaterThanOrEqual(1);
      expect(g.lives).toBeLessThanOrEqual(3);
      const tasks = Array.from({ length: i % 8 }, (_, k) => ({ id: `t${k}`, title: `کار ${k}`, done: k % 2 === 0, priority: (i + k) % 6, due: '' }));
      const sorted = sortTasks(tasks);
      expect(sorted).toHaveLength(tasks.length);
      expect(sorted.filter((t) => !t.done).length).toBeLessThanOrEqual(tasks.length);
      const answers = Array.from({ length: i % 5 }, (_, k) => ({ questionId: `q${k}`, score: (i + k) % 7 }));
      const sum = surveySummary(1, answers, 3);
      expect(sum.valid).toBe(answers.every((a) => a.score >= 1 && a.score <= 5));
      const d = { id: 'd', name: 'دستگاه', on: i % 2 === 0, targetTemp: 16 + (i % 20), battery: i % 100 };
      expect(setDevice([d], 'd', { targetTemp: i })[0].targetTemp).toBeGreaterThanOrEqual(16);
    }
  });
});
