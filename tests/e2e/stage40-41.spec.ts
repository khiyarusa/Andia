import { expect, test } from '@playwright/test';

test('مرحله ۴۰: پنل برابری پیش‌نمایش و خروجی', async ({ page }) => {
  await page.goto('/?quality=parity');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('quality-dialog')).toBeVisible();
  await expect(page.getByTestId('parity-section')).toBeVisible();
  await expect(page.getByTestId('parity-summary')).toContainText('برابری برقرار');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-40-parity.png', { fullPage: false });
});

test('مرحله ۴۱: پنل شبیه‌ساز و مسیر اصلی', async ({ page }) => {
  await page.goto('/?quality=device');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('quality-tab-device').click();
  await expect(page.getByTestId('device-section')).toBeVisible();
  await expect(page.getByTestId('device-profile-pixel6-api35')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-41-device.png', { fullPage: false });
});
