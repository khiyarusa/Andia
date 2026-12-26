import { expect, test } from '@playwright/test';

test('مرحله ۵۹: راهنمای انسانی داخل ابزار', async ({ page }) => {
  await page.goto('/?quality=guide');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('guide-section')).toBeVisible();
  await expect(page.getByTestId('guide-section')).toContainText('پنج قدم شروع');
  await expect(page.getByTestId('guide-section')).toContainText('انتشار فقط با دستور امین');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-59-guide.png', { fullPage: false });
});
