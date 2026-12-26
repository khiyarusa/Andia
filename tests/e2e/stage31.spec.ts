import { expect, test } from '@playwright/test';

test('مرحله ۳۱: پنل کد سفارشی Kotlin/Compose با مجوز کمینه و جزء سفارشی', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('rail-agent').click();
  await page.getByTestId('side-tab-library').click();
  const panel = page.getByTestId('custom-panel');
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toBeVisible();
  await page.getByTestId('custom-capability').selectOption('camera');
  await expect(panel).toContainText('android.permission.CAMERA');
  await page.getByTestId('custom-add-file').click();
  await expect(page.getByTestId('custom-file-list')).toContainText('CustomCard.kt');
  await page.getByTestId('custom-add-component').click();
  await expect(page.getByTestId('custom-component-list')).toContainText('CustomCard()');
  await expect(page.getByTestId('custom-summary')).toContainText('1 فایل');
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('stage-31-custom-code.png', { fullPage: false });

  // کد ممنوع باید پیام انسانی بدهد و چیزی اضافه نکند
  await page.getByTestId('custom-file-name').fill('Evil');
  await page.getByTestId('custom-code').fill('@Composable\nfun Evil() {\n    WebView(this).loadUrl("https://x")\n}');
  await page.getByTestId('custom-add-file').click();
  await expect(page.getByTestId('custom-errors')).toContainText('WebView');
  await expect(page.getByTestId('custom-file-list')).not.toContainText('Evil.kt');
});
