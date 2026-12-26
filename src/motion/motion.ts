// انیمیشن، حرکت و نمودار تعاملی (مرحله ۵۲): توکن مشترک پیش‌نمایش/خروجی و احترام به کاهش حرکت
import type { ProjectIr } from '../ir/types';
import { measureIr } from '../perf/budget';

export interface MotionProfile {
  reduced: boolean;
  weakDevice: boolean;
  pageAnimation: 'fade' | 'slide' | 'none';
  durations: { fast: number; normal: number; slow: number };
  pressScale: number;
  chartAnimate: boolean;
  gestures: { tap: number; moveThresholdPx: number; longPressMs: number };
  note: string;
}

export const MOTION_TOKENS = {
  fast: 140,
  normal: 240,
  slow: 360,
  weakFast: 80,
  weakNormal: 150,
  weakMax: 160,
  pressScale: 0.97,
  tapMs: 180,
  moveThresholdPx: 10,
  longPressMs: 420,
} as const;

export function resolveMotion(
  ir: ProjectIr,
  options: { systemReducedMotion?: boolean; deviceWeak?: boolean } = {},
): MotionProfile {
  const reduced = Boolean(options.systemReducedMotion);
  const weak = options.deviceWeak ?? measureIr(ir).weakMode;
  const requested = ir.navigation.transition === 'fade' ? 'fade' : ir.navigation.transition === 'slide' ? 'slide' : 'none';
  if (reduced) {
    return {
      reduced: true,
      weakDevice: weak,
      pageAnimation: 'none',
      durations: { fast: 0, normal: 0, slow: 0 },
      pressScale: 1,
      chartAnimate: false,
      gestures: { tap: 0, moveThresholdPx: MOTION_TOKENS.moveThresholdPx, longPressMs: MOTION_TOKENS.longPressMs },
      note: 'کاهش حرکت سیستم فعال است؛ همه‌ی انیمیشن‌ها و گذارها خاموش‌اند.',
    };
  }
  if (weak) {
    return {
      reduced: false,
      weakDevice: true,
      pageAnimation: requested === 'none' ? 'none' : 'fade',
      durations: { fast: MOTION_TOKENS.weakFast, normal: MOTION_TOKENS.weakNormal, slow: MOTION_TOKENS.weakMax },
      pressScale: 1,
      chartAnimate: true,
      gestures: { tap: 140, moveThresholdPx: MOTION_TOKENS.moveThresholdPx, longPressMs: MOTION_TOKENS.longPressMs },
      note: 'گوشی ضعیف: گذار سنگین به محو ساده و انیمیشن‌ها به سقف ۱۶۰ میلی‌ثانیه سبک شد.',
    };
  }
  return {
    reduced: false,
    weakDevice: false,
    pageAnimation: requested,
    durations: { fast: MOTION_TOKENS.fast, normal: MOTION_TOKENS.normal, slow: MOTION_TOKENS.slow },
    pressScale: MOTION_TOKENS.pressScale,
    chartAnimate: true,
    gestures: { tap: MOTION_TOKENS.tapMs, moveThresholdPx: MOTION_TOKENS.moveThresholdPx, longPressMs: MOTION_TOKENS.longPressMs },
    note: 'حرکت کامل نرم با توکن مشترک پیش‌نمایش و خروجی.',
  };
}

/** نرخ قاب اندازه‌گیری‌شده را به بودجه‌ی گوشی ضعیف (۳۳ms) مقایسه می‌کند. */
export function frameBudgetVerdict(
  frames: { collected: number; totalMs: number; worstFrameMs: number }[],
  weak: boolean,
): { averageFrameMs: number; worstFrameMs: number; frameBudgetMs: number; passed: boolean; summary: string } {
  const collected = frames.reduce((sum, f) => sum + f.collected, 0);
  const totalMs = frames.reduce((sum, f) => sum + f.totalMs, 0);
  const worstFrameMs = frames.reduce((max, f) => Math.max(max, f.worstFrameMs), 0);
  const averageFrameMs = collected > 0 ? totalMs / collected : 0;
  const frameBudgetMs = weak ? 33 : 16;
  const passed = collected > 0 && averageFrameMs <= frameBudgetMs && worstFrameMs <= frameBudgetMs * 2.5;
  return {
    averageFrameMs: Math.round(averageFrameMs * 10) / 10,
    worstFrameMs: Math.round(worstFrameMs * 10) / 10,
    frameBudgetMs,
    passed,
    summary: passed
      ? `میانگین قاب ${Math.round(averageFrameMs * 10) / 10}ms در بودجه‌ی ${frameBudgetMs}ms است.`
      : `رگرسیون نرخ قاب: میانگین ${Math.round(averageFrameMs * 10) / 10}ms از بودجه‌ی ${frameBudgetMs}ms بیشتر است.`,
  };
}

/** ژست لمسی مشترک برای دکمه‌ها و کارت‌ها؛ در حالت کاهش حرکت فشرده‌سازی ندارد. */
export function gestureFeedback(distancePx: number, heldMs: number, profile: MotionProfile): {
  kind: 'tap' | 'long-press' | 'drag' | 'none';
  scale: number;
  message: string;
} {
  if (distancePx >= profile.gestures.moveThresholdPx) {
    return { kind: 'drag', scale: 1, message: 'کشیدن شروع شد؛ رها کن تا جابه‌جا شود.' };
  }
  if (heldMs >= profile.gestures.longPressMs) {
    return { kind: 'long-press', scale: 1, message: 'لمس طولانی: پیش‌نمایش یا منوی گزینه‌ها.' };
  }
  if (heldMs >= 0 && distancePx >= 0) {
    return { kind: 'tap', scale: profile.pressScale, message: 'لمس کوتاه.' };
  }
  return { kind: 'none', scale: 1, message: '' };
}
