import { expect, test } from '@playwright/test';

test('مرحله ۴۸: بسته‌بندی ویندوز', async ({ page }) => {
  await page.goto('/?quality=packaging');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('packaging-section')).toBeVisible();
  await expect(page.getByTestId('packaging-section')).toContainText('بدون ادمین');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-48-packaging.png', { fullPage: false });
});

test('مرحله ۴۹: بسته‌بندی مک و لینوکس', async ({ page }) => {
  await page.goto('/?quality=platforms');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('platforms-section')).toBeVisible();
  await expect(page.getByTestId('platforms-section')).toContainText('Secret Service');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-49-platforms.png', { fullPage: false });
});

test('مرحله ۵۰: به‌روزرسانی امضاشده‌ی داخلی', async ({ page }) => {
  await page.goto('/?quality=updater');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('updater-section')).toBeVisible();
  await expect(page.getByTestId('updater-section')).toContainText('امضای اجباری');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-50-updater.png', { fullPage: false });
});
