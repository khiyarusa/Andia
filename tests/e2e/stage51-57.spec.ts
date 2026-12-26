import { expect, test } from '@playwright/test';

async function openQuality(page: import('@playwright/test').Page, id: string) {
  await page.goto(`/?quality=${id}`);
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test('مرحله ۵۱: مهاجرت IR و وارد کردن پروژه', async ({ page }) => {
  await openQuality(page, 'migration');
  await expect(page.getByTestId('migration-section')).toBeVisible();
  await expect(page.getByTestId('migration-section')).toContainText('چک‌پوینت خودکار');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-51-migration.png', { fullPage: false });
});

test('مرحله ۵۲: انیمیشن، حرکت و نمودار پیشرفته', async ({ page }) => {
  await openQuality(page, 'motion');
  await expect(page.getByTestId('motion-section')).toBeVisible();
  await expect(page.getByTestId('motion-section')).toContainText('کاهش حرکت');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-52-motion.png', { fullPage: false });
});

test('مرحله ۵۳: آفلاین، همگام‌سازی و تعارض', async ({ page }) => {
  await openQuality(page, 'sync');
  await expect(page.getByTestId('sync-section')).toBeVisible();
  await expect(page.getByTestId('sync-section')).toContainText('پشتیبان');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-53-sync.png', { fullPage: false });
});

test('مرحله ۵۴: ویجت، میان‌بر و دیپ‌لینک', async ({ page }) => {
  await openQuality(page, 'widget');
  await expect(page.getByTestId('widget-section')).toBeVisible();
  await expect(page.getByTestId('widget-preview')).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-54-widget.png', { fullPage: false });
});

test('مرحله ۵۵: ممیزی دسترس‌پذیری و زبان', async ({ page }) => {
  await openQuality(page, 'a11y');
  await expect(page.getByTestId('a11y-section')).toBeVisible();
  await expect(page.getByTestId('a11y-section')).toContainText('قبول');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-55-a11y.png', { fullPage: false });
});

test('مرحله ۵۶: تشخیص، لاگ و گزارش خطا', async ({ page }) => {
  await openQuality(page, 'diagnostics');
  await expect(page.getByTestId('diagnostics-section')).toBeVisible();
  await expect(page.getByTestId('diag-export-preview')).toBeVisible();
  await page.getByTestId('diag-search').fill('بیلد');
  await expect(page.getByTestId('diag-log-row')).toHaveCount(1);
  await page.getByTestId('diag-search').fill('');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-56-diagnostics.png', { fullPage: false });
});

test('مرحله ۵۷: کتابخانه‌ی مثال و الگوی آماده', async ({ page }) => {
  await openQuality(page, 'examples');
  await expect(page.getByTestId('examples-section')).toBeVisible();
  await page.getByTestId('examples-search').fill('رزرو');
  await expect(page.getByTestId('examples-preview')).toContainText('رزرو');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('stage-57-examples.png', { fullPage: false });
});
