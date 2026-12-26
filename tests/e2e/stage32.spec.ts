import { expect, test } from '@playwright/test';

test('مرحله ۳۲: افزونه‌ی درگاه و نمودار با اعلام مجوز/تنظیمات، نصب با تأیید و حذف بی‌خطر', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('rail-agent').click();
  await page.getByTestId('side-tab-library').click();
  const panel = page.getByTestId('plugin-panel');
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('plugin-perms-map-advanced')).toContainText('ACCESS_FINE_LOCATION');
  await expect(page.getByTestId('plugin-payment-gateway')).toContainText('آدرس درگاه');
  await page.getByTestId('plugin-install-payment-gateway').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('plugin-summary')).toContainText('1 از 3');
  await page.getByTestId('plugin-install-chart-advanced').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('plugin-summary')).toContainText('2 از 3');
  await page.getByTestId('plugin-setting-chart-advanced-maxPoints').fill('100');
  await expect(page.getByTestId('plugin-summary')).toContainText('chart.interactive');
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('stage-32-plugins.png', { fullPage: false });

  await page.getByTestId('plugin-remove-payment-gateway').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('plugin-summary')).toContainText('1 از 3');
  await expect(page.getByTestId('plugin-payment-gateway')).toContainText('نصب‌نشده');
});
