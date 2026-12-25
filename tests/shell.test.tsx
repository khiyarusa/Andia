import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';

vi.mock('../src/editor/MonacoPanel', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="ویرایشگر کد">
      <button type="button" onClick={onClose}>
        بستن
      </button>
    </div>
  ),
}));

describe('پوسته‌ی ابزار', () => {
  it('چیدمان اصلی، ریل راست، نوار بالا و گوشه‌ی سازنده را نشان می‌دهد', async () => {
    const user = userEvent.setup();
    render(<App />);
    const shell = screen.getByTestId('app-shell');
    expect(shell).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('Andia')).toBeInTheDocument();

    const rail = screen.getByRole('navigation', { name: 'بخش‌های اصلی' });
    for (const label of ['صفحات', 'اجزا', 'داده', 'منطق', 'قالب‌ها', 'خروجی']) {
      expect(within(rail).getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    expect(screen.getByTestId('creator-corner').textContent).toContain(
      'امین · تلگرام @mozrd · روبیکا @angosht0',
    );
    await user.click(screen.getByTestId('rail-agent'));
    expect(screen.getByRole('complementary', { name: 'ایجنت اندیا' })).toBeInTheDocument();
  });

  it('تم روشن و تاریک را جابه‌جا می‌کند و روی سند اعمال می‌کند', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-theme', 'light');
    await user.click(screen.getByTestId('theme-toggle'));
    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('اندازه‌ی گوشی، چرخش، فونت بزرگ و تم پیش‌نمایش را زنده عوض می‌کند', async () => {
    const user = userEvent.setup();
    render(<App />);
    const phone = screen.getByTestId('phone-frame');
    expect(phone).toHaveAttribute('data-device', 'medium');
    expect(phone).toHaveAttribute('data-orientation', 'portrait');

    await user.click(screen.getByTestId('device-small'));
    expect(phone).toHaveAttribute('data-device', 'small');
    await user.click(screen.getByTestId('device-large'));
    expect(phone).toHaveAttribute('data-device', 'large');
    await user.click(screen.getByTestId('rotate'));
    expect(phone).toHaveAttribute('data-orientation', 'landscape');
    await user.click(screen.getByTestId('toolbar-more'));
    await user.click(screen.getByTestId('large-font'));
    expect(phone).toHaveAttribute('data-large-font', 'true');
    await user.click(screen.getByTestId('preview-theme'));
    expect(phone).toHaveAttribute('data-preview-theme', 'dark');
  });

  it('حالت ویرایش و اجرا را عوض می‌کند و در اجرا راهنما نشان می‌دهد', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByText(/حالت اجرا/)).not.toBeInTheDocument();
    await user.click(screen.getByTestId('mode-play'));
    expect(screen.getByText(/حالت اجرا/)).toBeInTheDocument();
    await user.click(screen.getByTestId('mode-edit'));
    expect(screen.queryByText(/حالت اجرا/)).not.toBeInTheDocument();
  });

  it('ویرایشگر کد تنبل باز و بسته می‌شود و انتخاب ریل پیام انسانی می‌دهد', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'کد' }));
    expect(await screen.findByRole('dialog', { name: 'ویرایشگر کد' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'بستن' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('rail-data'));
    expect(screen.getByTestId('toast')).toHaveTextContent('بخش «داده» در گام بعدی باز می‌شود.');
  });
});
