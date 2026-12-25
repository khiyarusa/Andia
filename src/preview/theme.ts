import type { CSSProperties } from 'react';
import type { ProjectIr } from '../ir/types';

export function irColorVar(token: string | undefined): string | undefined {
  if (!token) return undefined;
  if (token === 'transparent') return 'transparent';
  return `var(--pv-${token.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)})`;
}

export function irPreviewStyle(ir: ProjectIr, mode: 'light' | 'dark'): CSSProperties {
  const colors = ir.theme.colors[mode];
  const vars: Record<string, string> = {};
  const set = (name: string, value: string | number | undefined) => {
    if (value !== undefined) vars[name] = String(value);
  };
  set('--pv-bg', colors.background);
  set('--pv-surface', colors.surface);
  set('--pv-surface-2', colors.surfaceVariant);
  set('--pv-primary', colors.primary);
  set('--pv-primary-strong', colors.primary);
  set('--pv-on-primary', colors.onPrimary);
  set('--pv-primary-soft', colors.primarySoft);
  set('--pv-ink', colors.ink);
  set('--pv-soft', colors.inkSoft);
  set('--pv-line', colors.outline);
  set('--pv-accent', colors.accent);
  set('--pv-accent-soft', colors.accentSoft);
  set('--pv-accent-ink', colors.accentInk);
  set('--pv-danger', colors.danger);
  set('--pv-danger-soft', colors.dangerSoft);
  set('--pv-success', colors.success);
  set('--pv-success-soft', colors.successSoft);
  // نام‌های هگز رنگ برای توکن‌های ناشناخته‌ی احتمالی از طریق رنگ‌های مستقیم
  for (const [token, value] of Object.entries(colors)) {
    vars[`--pv-${token.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`] = value;
  }
  for (const [token, value] of Object.entries(ir.theme.spacing)) {
    vars[`--pv-space-${token}`] = `${value}px`;
  }
  for (const [token, value] of Object.entries(ir.theme.radius)) {
    vars[`--pv-radius-${token}`] = `${value}px`;
  }
  for (const [token, value] of Object.entries(ir.theme.fontSizes)) {
    vars[`--pv-fs-${token}`] = `${value}px`;
  }
  for (const [token, value] of Object.entries(ir.theme.weights)) {
    vars[`--pv-weight-${token}`] = String(value);
  }
  set('--pv-font', `'${ir.theme.fontFamily}', 'Vazirmatn', sans-serif`);
  return vars as CSSProperties;
}
