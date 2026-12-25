import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import demoIr from '../src/generated/preview-demo-ir.json';
import type { ProjectIr } from '../src/ir/types';
import { PreviewApp } from '../src/preview/PreviewApp';
import { formatBound, formatMoneyFa, toLatinDigits } from '../src/preview/runtime';

const demo = demoIr as unknown as ProjectIr;

function renderPreview(overrides: Partial<Parameters<typeof PreviewApp>[0]> = {}) {
  const onSelectNode = vi.fn();
  const onScenarioChange = vi.fn();
  const utils = render(
    <PreviewApp
      ir={demo}
      mode="play"
      previewTheme="light"
      largeFont={false}
      scenario="normal"
      onScenarioChange={onScenarioChange}
      selectedNodeId={null}
      onSelectNode={onSelectNode}
      {...overrides}
    />,
  );
  return { ...utils, onSelectNode, onScenarioChange };
}

describe('رندر زنده‌ی IR در قاب گوشی', () => {
  it('صفحه‌ی شروع را از IR با متن فارسی، قیمت تومان و جهت RTL رندر می‌کند', () => {
    renderPreview();
    const root = screen.getByTestId('preview-ir');
    expect(root).toHaveAttribute('dir', 'rtl');
    expect(root).toHaveAttribute('data-page', 'page_home');
    expect(screen.getByText('فروشگاه نمونه')).toBeInTheDocument();
    expect(screen.getByText('چای و خوراکی‌های خانه')).toBeInTheDocument();
    expect(screen.getByText('چای سیاه بهاره')).toBeInTheDocument();
    expect(screen.getByText('عسل کوهی')).toBeInTheDocument();
    expect(screen.getByText('۱۸۵٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('۳۲۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /خانه/ }).length).toBeGreaterThan(0);
  });

  it('Play ناوبری، کلیک ردیف کالا و برگشت را درست اجرا می‌کند', async () => {
    const user = userEvent.setup();
    renderPreview();
    await user.click(screen.getByRole('button', { name: /دیدن کالاها/ }));
    expect(screen.getByTestId('preview-ir')).toHaveAttribute('data-page', 'page_products');
    expect(screen.getByText('زعفران سرگل')).toBeInTheDocument();
    // برگشت با دکمه‌ی نوار بالا
    await user.click(screen.getByRole('button', { name: 'برگشت' }));
    expect(screen.getByTestId('preview-ir')).toHaveAttribute('data-page', 'page_home');
    // ناوبری پایین
    await user.click(within(screen.getByRole('navigation', { name: 'ناوبری برنامه' })).getByRole('button', { name: /کالاها/ }));
    expect(screen.getByTestId('preview-ir')).toHaveAttribute('data-page', 'page_products');
  });

  it('فرم اعتبارسنجی انسانی دارد و ارسال معتبر موفقیت نشان می‌دهد', async () => {
    const user = userEvent.setup();
    renderPreview();
    await user.click(screen.getByRole('button', { name: /فرم سفارش سریع/ }));
    expect(screen.getByTestId('preview-ir')).toHaveAttribute('data-page', 'page_form');
    expect(screen.queryByText('سفارش ثبت شد')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'ثبت سفارش' }));
    expect(await screen.findByText('نامت را بنویس')).toBeInTheDocument();
    expect(screen.getByText('شماره موبایلت را بنویس')).toBeInTheDocument();

    const name = screen.getByLabelText('نام و نام خانوادگی');
    const phone = screen.getByLabelText('شماره موبایل');
    await user.type(name, 'سارا محمدی');
    await user.type(phone, '0912');
    await user.click(screen.getByRole('button', { name: 'ثبت سفارش' }));
    expect(await screen.findByText('شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود')).toBeInTheDocument();

    await user.clear(phone);
    await user.type(phone, '۰۹۱۲۱۲۳۴۵۶۷');
    await user.click(screen.getByRole('button', { name: 'ثبت سفارش' }));
    expect(await screen.findByText('سفارش ثبت شد')).toBeInTheDocument();
    expect(await screen.findByTestId('preview-toast')).toHaveTextContent('سفارش‌ات گرفتیم');
  });

  it('حالت‌های خالی، بارگذاری و خطا با تلاش دوباره کار می‌کنند', () => {
    const { rerender, onScenarioChange } = renderPreview({ scenario: 'empty' });
    expect(document.querySelector('[data-state="empty"]')).toBeTruthy();
    rerender(
      <PreviewApp
        ir={demo}
        mode="play"
        previewTheme="light"
        largeFont={false}
        scenario="loading"
        onScenarioChange={onScenarioChange}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
      />,
    );
    expect(document.querySelector('[data-state="loading"]')).toBeTruthy();
    expect(document.querySelectorAll('.pvc-skeleton').length).toBe(2);
    rerender(
      <PreviewApp
        ir={demo}
        mode="play"
        previewTheme="light"
        largeFont={false}
        scenario="error"
        onScenarioChange={onScenarioChange}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
      />,
    );
    expect(document.querySelector('[data-state="error"]')).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'تلاش دوباره' });
    retry.click();
    expect(onScenarioChange).toHaveBeenCalledWith('normal');
  });

  it('ویرایش انتخاب جزء، تم تاریک و فونت بزرگ را زنده نشان می‌دهد', async () => {
    const user = userEvent.setup();
    const { onSelectNode, rerender } = renderPreview({ mode: 'edit', selectedNodeId: 'hero_title' });
    const root = screen.getByTestId('preview-ir');
    expect(root).toHaveClass('pv-edit');
    expect(root.style.getPropertyValue('--pv-bg')).toBe('#fbf7ef');
    expect(screen.getByText('چای و خوراکی‌های خانه').closest('[data-pnode]')).toHaveClass('pv-selected');
    await user.click(screen.getByText('تازه رسیده'));
    expect(onSelectNode).toHaveBeenCalledWith('page_home', 'hero_eyebrow');

    rerender(
      <PreviewApp
        ir={demo}
        mode="edit"
        previewTheme="dark"
        largeFont
        scenario="normal"
        onScenarioChange={vi.fn()}
        selectedNodeId={null}
        onSelectNode={onSelectNode}
      />,
    );
    const dark = screen.getByTestId('preview-ir');
    expect(dark.style.getPropertyValue('--pv-bg')).toBe('#13201b');
    expect(dark.style.getPropertyValue('--pv-font-scale')).toBe('1.16');
    expect(dark).toHaveClass('pv-large-font');
  });

  it('نمایش شرطی با visibleWhen و داده‌ی نمونه کنترل می‌شود', () => {
    renderPreview({ scenario: 'empty' });
    expect(screen.queryByText('زعفران سرگل')).not.toBeInTheDocument();
    expect(screen.getByText('کالایی برای نمایش نیست')).toBeInTheDocument();
  });

  it('صفحه‌ی خالی راهنمای قدم بعدی و افزودن سریع دارد', async () => {
    const user = userEvent.setup();
    const empty = JSON.parse(JSON.stringify(demo)) as ProjectIr;
    empty.pages[0].root.children = [];
    const onQuickAdd = vi.fn();
    render(
      <PreviewApp
        ir={empty}
        mode="edit"
        previewTheme="light"
        largeFont={false}
        scenario="normal"
        onScenarioChange={vi.fn()}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
        onQuickAdd={onQuickAdd}
      />,
    );
    const guide = screen.getByTestId('empty-page-guide');
    expect(guide).toHaveTextContent('این صفحه هنوز خالی است');
    await user.click(within(guide).getByRole('button', { name: 'افزودن متن' }));
    expect(onQuickAdd).toHaveBeenCalledWith('Text');
  });
});

describe('قالب‌بندی و ارقام فارسی', () => {
  it('پول، عدد و تبدیل ارقام را درست انجام می‌دهد', () => {
    expect(formatMoneyFa(185000)).toBe('۱۸۵٬۰۰۰ تومان');
    expect(formatBound(2, 'number')).toBe('۲');
    expect(toLatinDigits('۰۹۱۲۱۲۳۴۵۶۷')).toBe('09121234567');
  });
});
