import { expect, test } from '@playwright/test';

test('مرحله ۳۰: ویرایشگر DSL تایپ‌دار با راهنما و تکمیل در پنل منطق', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('rail-agent').click();
  await page.getByTestId('side-tab-library').click();
  await expect(page.getByTestId('logic-panel')).toBeVisible();
  await expect(page.getByTestId('open-dsl')).toBeVisible();
  await page.getByTestId('open-dsl').click();
  await expect(page.getByRole('dialog', { name: 'ویرایشگر کد' })).toBeVisible();
  await expect(page.getByTestId('dsl-editor')).toBeVisible();
  await expect(page.getByTestId('dsl-guide')).toContainText('ساختارهای DSL');
  await page.waitForTimeout(700);
  await expect(page).toHaveScreenshot('stage-30-logic-dsl.png', { fullPage: false });
  await page.getByTestId('dsl-check').click();
  await expect(page.getByTestId('dsl-issues')).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'ویرایشگر کد' });
  await dialog.getByRole('button', { name: 'بستن' }).click();
  await expect(page.getByRole('dialog', { name: 'ویرایشگر کد' })).toHaveCount(0);
});
