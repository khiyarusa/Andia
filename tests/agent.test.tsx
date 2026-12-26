import { render, screen, waitFor, within } from '@testing-library/react';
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

describe('ایجنت زنده روی بوم', () => {
  it('بنر تخفیف را قدم‌به‌قدم می‌سازد، Diff و چشم ایجنت نشان می‌دهد و قابل برگشت است', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('rail-agent'));
    const preview = screen.getByTestId('preview-ir');
    expect(within(preview).queryByText(/امروز ۱۰٪ تخفیف/)).not.toBeInTheDocument();
    expect(screen.getByTestId('undo')).toBeDisabled();

    await user.click(screen.getByTestId('agent-suggestion-0'));
    expect(await screen.findByTestId('agent-plan')).toBeInTheDocument();
    expect(screen.getByTestId('agent-stop')).toBeInTheDocument();

    await waitFor(
      () => {
        const steps = screen.getAllByTestId('agent-step');
        expect(steps.length).toBe(2);
        expect(steps.every((s) => s.getAttribute('data-status') === 'done')).toBe(true);
      },
      { timeout: 6000 },
    );
    expect(within(preview).getByText('امروز ۱۰٪ تخفیف روی همه‌ی کالاها')).toBeInTheDocument();
    expect(await screen.findByTestId('agent-diff')).toBeInTheDocument();
    expect(await screen.findByTestId('agent-eye')).toHaveTextContent('درخت UI:');
    expect(screen.getByTestId('undo')).toBeEnabled();

    await user.click(screen.getByTestId('agent-revert'));
    expect(within(preview).queryByText(/امروز ۱۰٪ تخفیف/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('agent-diff')).not.toBeInTheDocument();
    expect(screen.getByTestId('undo')).toBeDisabled();
    expect(screen.getByTestId('agent-messages')).toHaveTextContent('برگشت داده شد');
  }, 15000);

  it('وسط کار متوقف می‌شود و فقط تغییرهای انجام‌شده برمی‌گردند', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('rail-agent'));
    await user.click(screen.getByTestId('agent-suggestion-1'));
    await waitFor(
      () => {
        const steps = screen.getAllByTestId('agent-step');
        expect(steps.length).toBe(2);
        expect(steps[0].getAttribute('data-status')).toBe('done');
      },
      { timeout: 5000 },
    );
    await user.click(screen.getByTestId('agent-stop'));
    await waitFor(
      () => {
        expect(screen.getByTestId('agent-status')).toHaveTextContent('متوقف شد');
      },
      { timeout: 4000 },
    );
    const steps = screen.getAllByTestId('agent-step');
    expect(steps[1].getAttribute('data-status')).toBe('stopped');
    expect(screen.getByTestId('agent-revert')).toBeInTheDocument();
    await user.click(screen.getByTestId('agent-revert'));
    expect(screen.getByTestId('undo')).toBeDisabled();
  }, 15000);

  it('دستور مخرب و جمله‌ی ناشناخته هیچ تغییری نمی‌دهند', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('rail-agent'));
    const input = screen.getByTestId('agent-input');
    await user.type(input, 'همه‌ی کالاها را حذف کن{Enter}');
    expect(await screen.findByText(/حذف و تغییر مخرب را خودم انجام نمی‌دهم/)).toBeInTheDocument();
    expect(screen.queryByTestId('agent-plan')).not.toBeInTheDocument();
    expect(screen.getByTestId('undo')).toBeDisabled();
    await user.type(input, 'قیمت‌ها را دو برابر کن{Enter}');
    expect(await screen.findByText(/یاد نگرفته‌ام/)).toBeInTheDocument();
    expect(screen.getByTestId('undo')).toBeDisabled();
  }, 12000);

  it('کلید BYOK ماسک می‌شود و هرگز در متن صفحه نمی‌آید', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('rail-agent'));
    await user.click(screen.getByTestId('agent-key-button'));
    const box = await screen.findByTestId('key-box');
    expect(box).toHaveTextContent('کلید ذخیره نشده');
    const secret = ['sk', 'live', 'very', 'secret', '1234567890wxyz'].join('-');
    await user.type(screen.getByTestId('key-input'), secret);
    await user.click(screen.getByTestId('key-save'));
    expect(screen.getByTestId('key-status')).toHaveTextContent('••••wxyz');
    expect(document.body.textContent ?? '').not.toContain(secret);
    expect(JSON.stringify(localStorage)).not.toContain('wxyz');
    await user.click(screen.getByTestId('key-clear'));
    expect(screen.getByTestId('key-status')).toHaveTextContent('کلید ذخیره نشده');
  }, 12000);

  it('کتگوری صفحه و تم از پنل ایجنت با تأیید حذف و خودبررسی می‌گذرد', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('rail-agent'));
    const input = screen.getByTestId('agent-input');
    await user.type(input, 'یک صفحه‌ی تازه بساز{Enter}');
    await waitFor(
      () => {
        const steps = screen.getAllByTestId('agent-step');
        expect(steps.every((s) => s.getAttribute('data-status') === 'done')).toBe(true);
      },
      { timeout: 6000 },
    );
    expect(screen.getByTestId('agent-selfcheck')).toHaveAttribute('data-ok', 'true');
    expect(screen.getByTestId('agent-session-log')).toBeInTheDocument();
    await user.click(screen.getByTestId('agent-export-log'));
    expect(screen.getByTestId('agent-log-export')).toHaveTextContent('ساخت صفحه');
    expect(screen.getByTestId('agent-log-export')).toHaveTextContent('totalCostToman');
    expect(screen.getByTestId('agent-log-export')).toHaveTextContent('selfCheckOk');
    await waitFor(() => expect(screen.getByTestId('agent-status')).toHaveTextContent('آماده'), { timeout: 4000 });

    await user.type(input, 'دکمه را حذف کن{Enter}');
    expect(await screen.findByTestId('agent-confirm-box')).toBeInTheDocument();
    expect(screen.getByTestId('agent-confirm')).toBeInTheDocument();
    await user.click(screen.getByTestId('agent-reject'));
    expect(screen.queryByTestId('agent-confirm-box')).not.toBeInTheDocument();
    expect(screen.queryByTestId('agent-plan')).not.toBeInTheDocument();
    expect(screen.getByTestId('undo')).toBeEnabled();

    await user.type(input, 'تم تاریک کن{Enter}');
    await waitFor(
      () => {
        const steps = screen.getAllByTestId('agent-step');
        expect(steps[steps.length - 1].getAttribute('data-status')).toBe('done');
      },
      { timeout: 6000 },
    );
    expect(screen.getByTestId('undo')).toBeEnabled();
  }, 20000);

  it('پنل ایجنت در حین باز بودن بازرس از بین نمی‌رود', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('rail-agent'));
    await user.click(screen.getByTestId('agent-suggestion-0'));
    await screen.findByTestId('agent-plan');
    const heroTitle = document.querySelector('[data-pnode="hero_title"]') as HTMLElement;
    await user.click(heroTitle);
    expect(screen.getByTestId('inspector-panel')).toBeInTheDocument();
    await user.click(screen.getByTestId('side-tab-agent'));
    expect(await screen.findByTestId('agent-plan')).toBeInTheDocument();
    await waitFor(() => {
      const steps = screen.getAllByTestId('agent-step');
      expect(steps.every((s) => s.getAttribute('data-status') === 'done')).toBe(true);
    }, { timeout: 6000 });
  }, 15000);
});
