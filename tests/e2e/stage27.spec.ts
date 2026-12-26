import { expect, test, type Page } from '@playwright/test';

async function openAgent(page: Page) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('rail-agent').click();
  await expect(page.getByTestId('agent-input')).toBeVisible();
}

async function waitEyeReady(page: Page) {
  const shot = page.getByTestId('agent-eye-shot');
  await expect(page.getByTestId('agent-eye')).toBeVisible({ timeout: 9000 });
  await expect(shot).toBeVisible({ timeout: 9000 });
  await expect
    .poll(() => shot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 9000 })
    .toBe(true);
}

test('مرحله ۲۷: الگوی آماده، تأیید حساس جدا و لاگ نشست', async ({ page }) => {
  await openAgent(page);
  const input = page.getByTestId('agent-input');
  await input.fill('مثال بنر تخفیف را نشان بده');
  await input.press('Enter');
  await expect(page.getByTestId('agent-step').first()).toHaveAttribute('data-status', 'done', { timeout: 8000 });
  await expect(page.getByTestId('agent-selfcheck')).toHaveAttribute('data-ok', 'true');
  await waitEyeReady(page);
  await page.waitForTimeout(220);
  await expect(page).toHaveScreenshot('stage-27-agent-example.png', { fullPage: false });

  await input.fill('دوربین را روشن کن');
  await input.press('Enter');
  await expect(page.getByTestId('agent-confirm-box')).toBeVisible();
  await expect(page.getByTestId('agent-confirm')).toContainText('تأیید تغییر مجوز');
  await page.waitForTimeout(180);
  await expect(page).toHaveScreenshot('stage-27-agent-sensitive.png', { fullPage: false });
  await page.getByTestId('agent-reject').click();
  await expect(page.getByTestId('agent-confirm-box')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toBeEnabled();
});
