import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import demoIr from '../src/generated/preview-demo-ir.json';
import { CommandBus } from '../src/ir/bus';
import type { ProjectIr } from '../src/ir/types';
import { validateIr } from '../src/ir/validate';
import {
  PALETTE_ITEMS,
  defaultDropContainer,
  nextCloneId,
  planAddComponent,
} from '../src/lib/componentFactory';

vi.mock('../src/editor/MonacoPanel', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="ویرایشگر کد">
      <button type="button" onClick={onClose}>
        بستن
      </button>
    </div>
  ),
}));

const demo = demoIr as unknown as ProjectIr;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('کارخانه‌ی جزءها', () => {
  it('همه‌ی جزءهای پالت را معتبر و با شناسه‌ی یکتا می‌سازد', () => {
    const bus = new CommandBus(clone(demo));
    for (const item of PALETTE_ITEMS) {
      const page = bus.state.pages[0];
      const plan = planAddComponent(bus.state, item.kind, page.id, defaultDropContainer(page), null);
      expect('commands' in plan, `plan for ${item.kind}`).toBe(true);
      if ('commands' in plan) {
        const result = bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands });
        expect(result.diff.length).toBeGreaterThan(0);
        expect(validateIr(bus.state)).toEqual([]);
        expect(bus.state.pages[0].root.children.length).toBeGreaterThan(0);
      }
    }
    // adding again produces unique id
    const page = bus.state.pages[0];
    const p1 = planAddComponent(bus.state, 'Text', page.id, defaultDropContainer(page), null);
    expect('commands' in p1).toBe(true);
    if ('commands' in p1) {
      bus.applyTransaction({ title: p1.title, actor: 'human', commands: p1.commands });
      const p2 = planAddComponent(bus.state, 'Text', page.id, defaultDropContainer(page), null);
      expect('commands' in p2 && p2.nodeId).not.toBe(p1.nodeId);
    }
  });

  it('حالت‌های خطا و برش را انسانی برمی‌گرداند', () => {
    const ir = clone(demo);
    const noAssets = clone(demo);
    noAssets.assets = [];
    const res = planAddComponent(noAssets, 'Image', noAssets.pages[0].id, defaultDropContainer(noAssets.pages[0]), null);
    expect('error' in res && res.error).toContain('تصویر');
    const badParent = planAddComponent(ir, 'Text', 'page_home', 'hero_title', null);
    expect('error' in badParent).toBe(true);
    const missing = planAddComponent(ir, 'Text', 'no_page', 'x', null);
    expect('error' in missing).toBe(true);
    expect(nextCloneId(ir, 'promo')).toBe('promo_copy');
    ir.pages[0].root.children.push({ ...ir.pages[0].root.children[0], id: 'promo_copy' });
    expect(nextCloneId(ir, 'promo')).toBe('promo_copy2');
  });
});

describe('بوم ویرایش، پالت و بازرس', () => {
  it('کلیک روی پالت جزء را با فرمان اضافه می‌کند، انتخاب می‌کند و Undo/Redo دارد', async () => {
    const user = userEvent.setup();
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    expect(within(preview).queryByText('متن تازه')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('palette-text'));
    expect(await within(preview).findByText('متن تازه')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-panel')).toBeInTheDocument();
    expect(screen.getByTestId('side-tab-inspector')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('undo')).toBeEnabled();

    await user.click(screen.getByTestId('undo'));
    expect(within(preview).queryByText('متن تازه')).not.toBeInTheDocument();
    expect(screen.getByTestId('redo')).toBeEnabled();
    await user.click(screen.getByTestId('redo'));
    expect(within(preview).getByText('متن تازه')).toBeInTheDocument();
  });

  it('کشیدن از پالت روی ظرف، جزء را داخل همان ظرف می‌گذارد', async () => {
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    const hero = preview.querySelector('[data-pnode="hero"]') as HTMLElement;
    const dataTransfer = {
      types: ['application/x-andia-component'],
      getData: (type: string) => (type === 'application/x-andia-component' ? 'Banner' : ''),
      setData: () => undefined,
      dropEffect: 'copy',
    };
    fireEvent.dragOver(hero, { dataTransfer, clientX: 10, clientY: 10 });
    expect(hero.className).toContain('pv-drop-target');
    fireEvent.drop(hero, { dataTransfer, clientX: 10, clientY: 10 });
    expect(await within(preview).findByText('پیام تازه')).toBeInTheDocument();
    const heroNode = preview.querySelector('[data-pnode="hero"]') as HTMLElement;
    expect(heroNode.querySelector('[data-pnode="cmp_banner_1"]')).toBeTruthy();
    expect(heroNode.className).not.toContain('pv-drop-target');
  });

  it('بازرس متن و رنگ را عوض می‌کند و فقط جزء انتخاب‌شده را نشان می‌دهد', async () => {
    const user = userEvent.setup();
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    await user.click(within(preview).getByText('چای و خوراکی‌های خانه'));
    const inspector = screen.getByTestId('inspector-panel');
    expect(within(inspector).getByText('hero_title')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'بازرس' })).toBeInTheDocument();

    const textInput = within(inspector).getByLabelText('متن') as HTMLInputElement;
    expect(textInput.value).toBe('چای و خوراکی‌های خانه');
    await user.clear(textInput);
    await user.type(textInput, 'چای و خوراکی تازه{Enter}');
    expect(within(preview).getByText('چای و خوراکی تازه')).toBeInTheDocument();
    await user.click(screen.getByTestId('undo'));
    expect(within(preview).getByText('چای و خوراکی‌های خانه')).toBeInTheDocument();

    // تغییر رنگ از سواچ‌ها
    const colorGroup = within(inspector).getByRole('group', { name: 'رنگ' });
    const primary = within(colorGroup).getByRole('button', { name: 'primary' });
    await user.click(primary);
    expect(primary).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByTestId('undo'));

    // بستن بازرس و رفتن به پنل ایجنت
    await user.click(within(inspector).getByRole('button', { name: 'بستن بازرس' }));
    expect(screen.queryByTestId('inspector-panel')).not.toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'ایجنت اندیا' })).toBeInTheDocument();
  });

  it('جابه‌جایی با دکمه‌های بازرس ترتیب را عوض می‌کند و قابل برگشت است', async () => {
    const user = userEvent.setup();
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    await user.click(within(preview).getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان'));
    const content = preview.querySelector('[data-pnode="home_content"]') as HTMLElement;
    const orderBefore = Array.from(content.querySelectorAll(':scope > [data-pnode]')).map(
      (el) => (el as HTMLElement).dataset.pnode,
    );
    expect(orderBefore[1]).toBe('promo');
    await user.click(screen.getByTestId('insp-move-up'));
    const orderAfter = Array.from(content.querySelectorAll(':scope > [data-pnode]')).map(
      (el) => (el as HTMLElement).dataset.pnode,
    );
    expect(orderAfter[0]).toBe('promo');
    await user.click(screen.getByTestId('undo'));
    const orderUndo = Array.from(content.querySelectorAll(':scope > [data-pnode]')).map(
      (el) => (el as HTMLElement).dataset.pnode,
    );
    expect(orderUndo[1]).toBe('promo');
  });

  it('حذف بدون تأیید انجام نمی‌شود و بعد از تأیید قابل Undo است', async () => {
    const user = userEvent.setup();
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    await user.click(within(preview).getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان'));
    await user.click(screen.getByTestId('insp-delete'));
    const dialog = await screen.findByTestId('confirm-dialog');
    expect(dialog).toHaveTextContent('حذف');
    await user.click(screen.getByTestId('confirm-cancel'));
    expect(within(preview).getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان')).toBeInTheDocument();

    await user.click(screen.getByTestId('insp-delete'));
    await screen.findByTestId('confirm-dialog');
    await user.click(screen.getByTestId('confirm-ok'));
    expect(within(preview).queryByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('undo'));
    expect(within(preview).getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان')).toBeInTheDocument();
  });

  it('تکثیر از بازرس کپی با شناسه‌ی تازه می‌سازد و انتخاب می‌کند', async () => {
    const user = userEvent.setup();
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    await user.click(within(preview).getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان'));
    await user.click(screen.getByTestId('insp-duplicate'));
    const inspector = screen.getByTestId('inspector-panel');
    expect(within(inspector).getByText('promo_copy')).toBeInTheDocument();
    expect(within(preview).getAllByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان').length).toBe(2);
    await user.click(screen.getByTestId('undo'));
    expect(within(preview).getAllByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان').length).toBe(1);
  });

  it('تغییر رفتار از بازرس در حالت Play اثر واقعی دارد', async () => {
    const user = userEvent.setup();
    render(<App />);
    const preview = screen.getByTestId('preview-ir');
    await user.click(within(preview).getByRole('button', { name: /دیدن کالاها/ }));
    const inspector = screen.getByTestId('inspector-panel');
    const pageSelect = within(inspector).getByLabelText('صفحه‌ی مقصد') as HTMLSelectElement;
    expect(pageSelect.value).toBe('page_products');
    await user.selectOptions(pageSelect, 'page_form');
    await user.click(screen.getByTestId('mode-play'));
    await user.click(within(screen.getByTestId('preview-ir')).getByRole('button', { name: /دیدن کالاها/ }));
    expect(screen.getByTestId('preview-ir')).toHaveAttribute('data-page', 'page_form');
  });
});
