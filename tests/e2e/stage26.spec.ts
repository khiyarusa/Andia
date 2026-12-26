import { expect, test, type Page } from '@playwright/test';

async function openAgent(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('rail-agent').click();
  await expect(page.getByTestId('agent-input')).toBeVisible();
}

test('مرحله ۲۶: کتگوری صفحه از پنل ایجنت، تأیید حذف و خودبررسی', async ({ page }) => {
  await openAgent(page);
  const input = page.getByTestId('agent-input');
  await input.fill('یک صفحه‌ی تازه بساز');
  await input.press('Enter');
  await expect(page.getByTestId('agent-step').first()).toHaveAttribute('data-status', 'done', { timeout: 8000 });
  await expect(page.getByTestId('agent-selfcheck')).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('agent-eye')).toContainText('درخت UI:');
  const eyeShot = page.getByTestId('agent-eye-shot');
  await expect(eyeShot).toBeVisible({ timeout: 9000 });
  await expect
    .poll(() => eyeShot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 9000 })
    .toBe(true);
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot('stage-26-agent-categories.png', { fullPage: false });

  await input.fill('دکمه را حذف کن');
  await input.press('Enter');
  await expect(page.getByTestId('agent-confirm-box')).toBeVisible();
  await expect(page.getByTestId('agent-reject')).toBeVisible();
  await page.waitForTimeout(180);
  await expect(page).toHaveScreenshot('stage-26-agent-confirm.png', { fullPage: false });
  await page.getByTestId('agent-reject').click();
  await expect(page.getByTestId('agent-confirm-box')).toHaveCount(0);
});

test('مرحله ۲۶: تم تاریک و RTL سالم با پنل ایجنت', async ({ page }) => {
  await openAgent(page, '/?theme=dark&previewTheme=dark');
  const input = page.getByTestId('agent-input');
  await input.fill('تم روشن کن');
  await input.press('Enter');
  await expect(page.getByTestId('agent-step').first()).toHaveAttribute('data-status', 'done', { timeout: 8000 });
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot('stage-26-agent-dark.png', { fullPage: false });
});
