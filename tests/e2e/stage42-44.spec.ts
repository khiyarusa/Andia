import { expect, test } from '@playwright/test';

test('مرحله ۴۲: پنل امضا، کی‌استور و AAB', async ({ page }) => {
  await page.goto('/?quality=signing');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('signing-section')).toBeVisible();
  await expect(page.getByTestId('signing-backup-warning')).toContainText('پشتیبان');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-42-signing.png', { fullPage: false });
});

test('مرحله ۴۳: پنل Doctor کامل و آینه و کش', async ({ page }) => {
  await page.goto('/?quality=doctor');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('doctor-full-section')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-43-doctor.png', { fullPage: false });
});

test('مرحله ۴۴: پنل نگاشت خطای Gradle به زبان ساده', async ({ page }) => {
  await page.goto('/?quality=errors');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.getByTestId('errors-section')).toBeVisible();
  await expect(page.getByTestId('error-row-unknown')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-44-errors.png', { fullPage: false });
});
