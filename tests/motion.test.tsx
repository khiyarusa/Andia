// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import {
  MOTION_TOKENS,
  frameBudgetVerdict,
  gestureFeedback,
  resolveMotion,
} from '../src/motion/motion';
import { PreviewApp } from '../src/preview/PreviewApp';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;

function withChart(kind: 'bar' | 'line' = 'bar'): ProjectIr {
  const ir = base();
  ir.i18n.strings[ir.i18n.defaultLocale].chart_title = 'فروش هفتگی';
  const home = ir.pages[0].root.children.find((c) => c.id === 'home_content')!;
  home.children.unshift({
    id: 'chart_demo',
    type: 'Chart',
    props: { titleKey: 'chart_title', chartType: kind, values: [4, 8, 6, 10, 7] },
    children: [],
    events: {},
  });
  return ir;
}

describe('انیمیشن، حرکت و نمودار (مرحله ۵۲)', () => {
  it('قرارداد: توکن‌های حرکت در حالت عادی، گوشی ضعیف و کاهش حرکت سیستم درست‌اند', () => {
    const ir = withChart();
    const full = resolveMotion(ir, { systemReducedMotion: false, deviceWeak: false });
    expect(full.durations).toEqual({ fast: MOTION_TOKENS.fast, normal: MOTION_TOKENS.normal, slow: MOTION_TOKENS.slow });
    expect(full.pressScale).toBe(MOTION_TOKENS.pressScale);
    expect(full.chartAnimate).toBe(true);
    const weak = resolveMotion(ir, { systemReducedMotion: false, deviceWeak: true });
    expect(weak.durations.slow).toBeLessThanOrEqual(MOTION_TOKENS.weakMax);
    expect(weak.pageAnimation === 'fade' || weak.pageAnimation === 'none').toBe(true);
    expect(weak.pressScale).toBe(1);
    const reduced = resolveMotion(ir, { systemReducedMotion: true, deviceWeak: false });
    expect(reduced.reduced).toBe(true);
    expect(reduced.durations).toEqual({ fast: 0, normal: 0, slow: 0 });
    expect(reduced.pageAnimation).toBe('none');
    expect(reduced.chartAnimate).toBe(false);
    expect(reduced.pressScale).toBe(1);
    expect(gestureFeedback(2, 50, full).kind).toBe('tap');
    expect(gestureFeedback(2, 500, full).kind).toBe('long-press');
    expect(gestureFeedback(30, 50, full).kind).toBe('drag');
    expect(gestureFeedback(2, 50, reduced).scale).toBe(1);
  });

  it('قرارداد: نمودار ستونی با لمس مقدار را نشان می‌دهد و حالت کاهش حرکت در پیش‌نمایش خاموش است', () => {
    const ir = withChart('bar');
    const { container } = render(
      <PreviewApp ir={ir} mode="play" previewTheme="light" largeFont={false} scenario="normal" onScenarioChange={() => undefined} selectedNodeId={null} onSelectNode={() => undefined} />,
    );
    const root = container.querySelector('[data-testid="preview-ir"]')!;
    expect(root.getAttribute('data-motion')).toBe('full');
    expect(root.getAttribute('data-transition')).toBe('none');
    const cols = container.querySelectorAll<HTMLButtonElement>('.pvc-chart-col');
    expect(cols.length).toBe(5);
    fireEvent.click(cols[3]);
    expect(cols[3].getAttribute('data-active')).toBe('true');
    expect(container.querySelector('[data-testid="chart-readout"]')!.textContent).toContain('۱۰');
    fireEvent.click(cols[3]);
    expect(container.querySelector('[data-testid="chart-readout"]')).toBeNull();
  });

  it('قرارداد: بودجه‌ی نرخ قاب روی شبیه‌ساز ضعیف سنجیده می‌شود', () => {
    const good = frameBudgetVerdict([{ collected: 60, totalMs: 1500, worstFrameMs: 40 }], true);
    expect(good.passed).toBe(true);
    expect(good.frameBudgetMs).toBe(33);
    const bad = frameBudgetVerdict([{ collected: 60, totalMs: 3000, worstFrameMs: 80 }], true);
    expect(bad.passed).toBe(false);
    expect(bad.summary).toContain('رگرسیون');
    const normal = frameBudgetVerdict([{ collected: 100, totalMs: 1200, worstFrameMs: 20 }], false);
    expect(normal.frameBudgetMs).toBe(16);
    expect(normal.passed).toBe(true);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب گذار/کاهش حرکت/گوشی ضعیف/ژست سالم می‌ماند', () => {
    const transitions = ['none', 'fade', 'slide'];
    for (let i = 0; i < 512; i += 1) {
      const ir = base();
      ir.navigation.transition = transitions[i % transitions.length];
      ir.data.tables[0].rows = Array.from({ length: 300 * (i % 3) }, (_, k) => ({ ...ir.data.tables[0].rows[0], id: `r${k}` }));
      const reduced = i % 5 === 0;
      const profile = resolveMotion(ir, { systemReducedMotion: reduced });
      expect(profile.reduced, `seed=${i}`).toBe(reduced);
      if (reduced) {
        expect(profile.durations.normal).toBe(0);
        expect(profile.pageAnimation).toBe('none');
        expect(gestureFeedback(i % 40, i % 600, profile).scale).toBe(1);
      } else if (profile.weakDevice) {
        expect(profile.durations.slow).toBeLessThanOrEqual(MOTION_TOKENS.weakMax);
        expect(profile.pageAnimation).not.toBe('slide');
      } else {
        expect(profile.durations.normal).toBe(MOTION_TOKENS.normal);
        expect(profile.pageAnimation).toBe(ir.navigation.transition);
      }
      const verdict = frameBudgetVerdict([{ collected: 30 + (i % 90), totalMs: 500 + (i % 30) * 40, worstFrameMs: 10 + (i % 50) }], profile.weakDevice);
      expect(verdict.frameBudgetMs).toBe(profile.weakDevice ? 33 : 16);
      expect(verdict.passed).toBe(verdict.averageFrameMs <= verdict.frameBudgetMs && verdict.worstFrameMs <= verdict.frameBudgetMs * 2.5);
    }
  });
});
