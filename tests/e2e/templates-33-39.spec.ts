import { expect, test } from '@playwright/test';

const entries = [
  { id: 'reservation', stage: 33, page: 'page_services' },
  { id: 'education', stage: 34, page: 'page_courses' },
  { id: 'chat', stage: 35, page: 'page_conversations' },
  { id: 'health', stage: 36, page: 'page_today' },
  { id: 'finance', stage: 37, page: 'page_fin_home' },
  { id: 'media', stage: 38, page: 'page_gallery' },
  { id: 'game', stage: 39, page: 'page_game' },
];

for (const entry of entries) {
  test(`مرحله ${entry.stage}: قالب ${entry.id} روی IR اعمال و پیش‌نمایش زنده`, async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.getByTestId('rail-templates').click();
    await expect(page.getByTestId('template-dialog')).toBeVisible();
    await page.getByTestId(`template-apply-${entry.id}`).click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', entry.page);
    await page.waitForTimeout(250);
    await expect(page).toHaveScreenshot(`stage-${entry.stage}-template-${entry.id}.png`, { fullPage: false });
  });
}

test('جست‌وجوی قالب‌ها و اعمال قالب‌های باقی‌مانده‌ی مرحله ۳۹', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('rail-templates').click();
  await page.getByTestId('template-search').fill('نقشه');
  await expect(page.getByTestId('template-card-map')).toBeVisible();
  await expect(page.getByTestId('template-card-chat')).toHaveCount(0);
  await page.getByTestId('template-apply-map').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', 'page_map');
  for (const [id, pageId] of [['tasks', 'page_tasks'], ['survey', 'page_survey'], ['iot', 'page_iot']]) {
    await page.getByTestId('rail-templates').click();
    await page.getByTestId('template-apply-' + id).click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', pageId);
  }
});
