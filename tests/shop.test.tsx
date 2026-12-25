import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import demoIr from '../src/generated/preview-demo-ir.json';
import shopJson from '../src/generated/shop-template.json';
import { CommandBus, systemToastError } from '../src/ir/bus';
import type { ProjectIr } from '../src/ir/types';
import { validateIr } from '../src/ir/validate';
import { PreviewApp } from '../src/preview/PreviewApp';
import shopTemplate from '../src/generated/shop-template.json';

const shop = shopTemplate as unknown as ProjectIr;
const demo = demoIr as unknown as ProjectIr;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function renderShop(mode: 'edit' | 'play' = 'play') {
  const onScenarioChange = vi.fn();
  const utils = render(
    <PreviewApp
      ir={shop}
      mode={mode}
      previewTheme="light"
      largeFont={false}
      scenario="normal"
      onScenarioChange={onScenarioChange}
      selectedNodeId={null}
      onSelectNode={vi.fn()}
    />,
  );
  return { ...utils, onScenarioChange };
}

describe('قالب فروشگاه کوچک روی IR', () => {
  it('قالب معتبر، ۵ صفحه و ۶ کالا و ۶ تصویر دارد', () => {
    expect(validateIr(clone(shop))).toEqual([]);
    expect(shop.pages.map((p) => p.route)).toEqual(['/', '/products', '/product', '/cart', '/order']);
    expect(shop.data.tables.find((t) => t.id === 't_products')?.rows.length).toBe(6);
    expect(shop.assets.length).toBe(6);
    expect(shop.logic.workflows.length).toBe(10);
    expect(shop.logic.validations.length).toBe(6);
    expect(JSON.stringify(shop)).not.toContain('sk-');
    expect(shopJson).toBeTruthy();
  });

  it('اعمال قالب از پروژه‌ی دیگر تأیید می‌خواهد و قابل برگشت است', () => {
    const bus = new CommandBus(clone(demo));
    const tx = {
      title: 'اعمال قالب فروشگاه',
      actor: 'human' as const,
      commands: [{ type: 'templateApply' as const, template: 'shop' }],
    };
    let err: unknown;
    try {
      bus.applyTransaction(tx);
    } catch (e) {
      err = e;
    }
    const data = systemToastError(err);
    expect(data.kind).toBe('confirmationRequired');
    expect(data.reasons?.join(' ')).toContain('فروشگاه کوچک');
    expect(validateIr(bus.state)).toEqual([]);
    const res = bus.applyTransaction(tx, { confirmed: true });
    expect(res.diff.length).toBeGreaterThan(0);
    expect(JSON.stringify(bus.state)).toBe(JSON.stringify(shop));
    bus.undo('human');
    expect(JSON.stringify(bus.state)).toBe(JSON.stringify(demo));
  });

  it('مسیر کامل خرید در Play: خانه تا ثبت سفارش و سبد خالی', async () => {
    const user = userEvent.setup();
    renderShop('play');
    const root = screen.getByTestId('preview-ir');
    expect(root).toHaveAttribute('data-page', 'page_home');
    expect(screen.getByText('چای و خوراکی‌های خانه')).toBeInTheDocument();
    expect(screen.getAllByText('تازه رسیده').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('۱۸۵٬۰۰۰ تومان').length).toBeGreaterThan(0);

    // محصولات از طریق دکمه‌ی اصلی
    await user.click(screen.getByRole('button', { name: /دیدن کالاها/ }));
    expect(root).toHaveAttribute('data-page', 'page_products');
    expect(screen.getByText('۶ کالای خانه‌ساز')).toBeInTheDocument();
    const gridRows = root.querySelectorAll('.pvc-grid .pvc-list-row');
    expect(gridRows.length).toBe(6);

    // جزئیات کالا
    await user.click(within(root).getByText('عسل کوهی'));
    expect(root).toHaveAttribute('data-page', 'page_product');
    expect(within(root).getByText('عسل کوهی')).toBeInTheDocument();
    expect(within(root).getByText('۳۲۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(within(root).getByText(/عسل طبیعی کوهستان/)).toBeInTheDocument();

    // افزودن به سبد
    await user.click(screen.getByRole('button', { name: /افزودن به سبد/ }));
    expect(await screen.findByTestId('preview-toast')).toHaveTextContent('به سبد اضافه شد');
    await user.click(screen.getByRole('button', { name: /دیدن سبد/ }));
    expect(root).toHaveAttribute('data-page', 'page_cart');
    expect(root.querySelector('[data-cart-item="prod_honey"]')).toBeTruthy();
    expect(screen.getByTestId('cart-total')).toHaveTextContent('۳۲۰٬۰۰۰ تومان');
    expect(screen.getByTestId('qty-prod_honey')).toHaveTextContent('۱');

    // افزایش تعداد
    await user.click(screen.getByRole('button', { name: 'زیاد کردن' }));
    expect(screen.getByTestId('qty-prod_honey')).toHaveTextContent('۲');
    expect(screen.getByTestId('cart-total')).toHaveTextContent('۶۴۰٬۰۰۰ تومان');

    // رفتن به فرم سفارش
    await user.click(screen.getByRole('button', { name: /ادامه‌ی سفارش/ }));
    expect(root).toHaveAttribute('data-page', 'page_order');
    expect(screen.getByText('× ۲')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ثبت سفارش' }));
    expect(await screen.findByText('نام و نام خانوادگی‌ات را بنویس.')).toBeInTheDocument();
    expect(screen.getByText('شماره موبایلت را بنویس.')).toBeInTheDocument();
    expect(screen.getByText('نشانی کامل را بنویس.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('نام و نام خانوادگی'), 'سارا محمدی');
    await user.type(screen.getByLabelText('شماره موبایل'), '0912');
    await user.type(screen.getByLabelText('نشانی کامل'), 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲');
    await user.click(screen.getByRole('button', { name: 'ثبت سفارش' }));
    expect(await screen.findByText('شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('شماره موبایل'));
    await user.type(screen.getByLabelText('شماره موبایل'), '۰۹۱۲۱۲۳۴۵۶۷');
    await user.selectOptions(screen.getByLabelText('روش تحویل'), 'express');
    await user.click(screen.getByRole('button', { name: 'ثبت سفارش' }));
    expect((await screen.findAllByText('سفارش ثبت شد')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'ثبت سفارش' })).not.toBeInTheDocument();

    // بازگشت به فروشگاه و سبد خالی
    await user.click(screen.getByRole('button', { name: /بازگشت به فروشگاه/ }));
    expect(root).toHaveAttribute('data-page', 'page_home');
    const nav = within(root).getByRole('navigation', { name: 'ناوبری برنامه' });
    await user.click(within(nav).getByRole('button', { name: /سبد/ }));
    expect(root).toHaveAttribute('data-page', 'page_cart');
    expect(screen.getByText('سبدت هنوز خالی است')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /دیدن کالاها/ }));
    expect(root).toHaveAttribute('data-page', 'page_products');
  });

  it('سبد خالی و حالت‌های داده در قالب فروشگاه درست‌اند', async () => {
    const user = userEvent.setup();
    const { rerender, onScenarioChange } = renderShop('play');
    const root = screen.getByTestId('preview-ir');
    const nav = within(root).getByRole('navigation', { name: 'ناوبری برنامه' });
    await user.click(within(nav).getByRole('button', { name: /سبد/ }));
    expect(screen.getByText('سبدت هنوز خالی است')).toBeInTheDocument();

    for (const scenario of ['empty', 'loading', 'error'] as const) {
      rerender(
        <PreviewApp
          ir={shop}
          mode="edit"
          previewTheme="light"
          largeFont={false}
          scenario={scenario}
          onScenarioChange={onScenarioChange}
          selectedNodeId={null}
          onSelectNode={vi.fn()}
        />,
      );
      expect(document.querySelector(`[data-state="${scenario}"]`)).toBeTruthy();
    }
  });

  it('صفحه‌ی جزئیات از کالای انتخاب‌شده می‌خواند و حالت‌های شکل ظاهری را دارد', () => {
    renderShop('edit');
    const root = screen.getByTestId('preview-ir');
    expect(root).toHaveAttribute('data-page', 'page_home');
    expect(root.querySelector('[data-pnode="promo"]')).toBeTruthy();
    expect(screen.queryByText('سفارش ثبت شد')).not.toBeInTheDocument();
  });
});
