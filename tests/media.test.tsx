// @vitest-environment jsdom
import { render, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { planAddComponent } from '../src/lib/componentFactory';
import { MEDIA_LIBRARY } from '../src/components/LibraryPanel';
import { PreviewApp } from '../src/preview/PreviewApp';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
function addKinds(kinds: readonly any[]) {
  const bus = new CommandBus(base());
  for (const kind of kinds) {
    const plan = planAddComponent(bus.state, kind, 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan failed ' + kind);
    bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
  }
  return bus;
}

describe('نمایش و رسانه (مرحله ۱۴)', () => {
  it('قرارداد: هر جزء رسانه ساخته می‌شود و IR معتبر است', () => {
    const bus = addKinds(typeof MEDIA_LIBRARY !== 'undefined' ? MEDIA_LIBRARY.map((i) => i.kind) : []);
    expect(MEDIA_LIBRARY.map((i) => i.kind)).toEqual(['Image', 'Video', 'Audio', 'Chart', 'Calendar']);
    expect(validateIr(bus.state)).toEqual([]);
    const json = JSON.stringify(bus.state);
    for (const kind of ['Video', 'Audio', 'Chart', 'Calendar']) expect(json).toContain(`"type":"${kind}"`);
  });

  it('ویدیو و صدا پخش/توقف می‌شوند و تقویم شمسی روز را انتخاب می‌کند', () => {
    const bus = addKinds(['Video', 'Audio', 'Chart', 'Calendar']);
    const calendarNode = (() => {
      const walk = (n: any): any => n.type === 'Calendar' ? n : ([...(n.children ?? [])].map(walk).find(Boolean) ?? null);
      return walk(bus.state.pages[0].root);
    })();
    const plan = planAddComponent(bus.state, 'DateField', 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan');
    // استیت تاریخ را روی صفحه بساز و به تقویم وصل کن
    bus.applyTransaction(
      {
        title: 'استیت تاریخ تقویم',
        actor: 'human',
        commands: [
          { type: 'stateVarSet', scope: 'page', pageId: 'page_home', stateVar: { id: 'st_cal', name: 'calDate', kind: 'string', initial: '' } },
          { type: 'componentPropSet', pageId: 'page_home', nodeId: calendarNode.id, key: 'stateKey', value: 'calDate' },
        ],
      },
      { confirmed: true },
    );
    const { container } = render(
      <PreviewApp ir={bus.state} mode="play" previewTheme="light" largeFont={false} scenario="normal" onScenarioChange={() => undefined} selectedNodeId={null} onSelectNode={() => undefined} />,
    );
    const video = container.querySelector('.pvc-video')!;
    expect(video.className).not.toContain('playing');
    fireEvent.click(video.querySelector('.pvc-media-play')!);
    expect(video.className).toContain('playing');
    const audio = container.querySelector('.pvc-audio')!;
    fireEvent.click(audio.querySelector('.pvc-media-play')!);
    expect(audio.className).toContain('playing');
    const day = container.querySelector('.pvc-cal-day') as HTMLButtonElement;
    fireEvent.click(day);
    expect(day.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.pvc-chart-bars')).toBeTruthy();
    const chart = container.querySelector('.pvc-chart')!;
    expect(chart.querySelectorAll('.pvc-chart-col').length).toBeGreaterThanOrEqual(3);
  });

  it('خطاها: نمودار بدون داده، نوع نمودار ناشناخته و تقویم با نوع بد', () => {
    const bus = addKinds(['Chart', 'Calendar']);
    const walk = (n: any): any[] => [n, ...(n.children ?? []).flatMap(walk)];
    const all = walk(bus.state.pages[0].root);
    const chart = all.find((n) => n.type === 'Chart');
    const cal = all.find((n) => n.type === 'Calendar');
    const bad = structuredClone(bus.state);
    const badAll = walk(bad.pages[0].root);
    const badChart = badAll.find((n) => n.id === chart.id);
    const badCal = badAll.find((n) => n.id === cal.id);
    delete badChart.props.values;
    badChart.props.chartType = 'pie3d';
    badCal.props.calendar = 'mars';
    badCal.props.stateKey = 'missing';
    const codes = validateIr(bad).map((i) => i.code);
    expect(codes).toContain('chart.empty');
    expect(codes).toContain('chart.kind');
    expect(codes).toContain('calendar.kind');
    expect(codes).toContain('binding.stateBroken');
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب نمودار و تقویم معتبر می‌ماند', () => {
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      ir.i18n.strings[ir.i18n.defaultLocale]['m_title'] = 'نمودار';
      const home = ir.pages[0].root.children.find((c) => c.id === 'home_content')!;
      const count = 2 + (i % 7);
      home.children.push({
        id: `chart_${i}`,
        type: 'Chart',
        props: { titleKey: 'm_title', chartType: i % 2 === 0 ? 'bar' : 'line', values: Array.from({ length: count }, (_, j) => (i + j) % 23) },
        children: [],
        events: {},
      });
      home.children.push({
        id: `cal_${i}`,
        type: 'Calendar',
        props: { titleKey: 'm_title', calendar: i % 2 === 0 ? 'jalali' : 'gregorian', year: 1404, month: 1 + (i % 12) },
        children: [],
        events: {},
      });
      expect(validateIr(ir)).toEqual([]);
    }
  });
});
