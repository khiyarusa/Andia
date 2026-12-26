import { expect, test } from '@playwright/test';

test('مرحله ۴۵: پنل بودجه‌ی پرفورمنس', async ({ page }) => {
  await page.goto('/?quality=perf');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('perf-section')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-45-perf.png', { fullPage: false });
});

test('مرحله ۴۶: پنل امنیت و حریم خصوصی', async ({ page }) => {
  await page.goto('/?quality=security');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('security-section')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-46-security.png', { fullPage: false });
});

test('مرحله ۴۷: پنل تست گسترده‌ی نهایی', async ({ page }) => {
  await page.goto('/?quality=mass');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('mass-section')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-47-mass.png', { fullPage: false });
});
