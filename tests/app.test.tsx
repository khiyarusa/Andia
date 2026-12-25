import { render, screen } from '@testing-library/react';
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

describe('پوسته‌ی شروع', () => {
  it('نام دقیق Andia و گوشه‌ی سازنده را نشان می‌دهد', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Andia');
    expect(screen.getByText('امین · تلگرام @mozrd · روبیکا @angosht0')).toBeInTheDocument();
    expect(screen.getByTestId('app-shell')).toHaveAttribute('dir', 'rtl');
  });

  it('ویرایشگر را فقط با درخواست کاربر و تنبل باز می‌کند', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ویرایشگر کد' }));
    expect(await screen.findByRole('dialog', { name: 'ویرایشگر کد' })).toBeInTheDocument();
  });
});
