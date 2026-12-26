import { expect, test, type Page } from '@playwright/test';

async function openKeyBox(page: Page) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.getByTestId('rail-agent').click();
  await page.getByTestId('agent-key-button').click();
  await expect(page.getByTestId('key-box')).toBeVisible();
}

test('مرحله ۲۸: ارائه‌دهنده، مدل لوکال، سقف هزینه، محتوای ارسالی و کلید ماسک‌شده', async ({ page }) => {
  await openKeyBox(page);
  await expect(page.getByTestId('key-provider').locator('option')).toHaveCount(4);
  await page.getByTestId('key-provider').selectOption('ollama');
  await expect(page.getByTestId('provider-base-url')).toHaveValue('http://localhost:11434/v1');
  await expect(page.getByTestId('provider-model')).toHaveValue('qwen2.5-coder');
  await page.getByTestId('provider-cap').fill('25000');
  await expect(page.getByTestId('cost-meter')).toContainText('۲۵٬۰۰۰');
  await page.getByTestId('payload-preview-button').click();
  await expect(page.getByTestId('payload-preview')).toContainText('localhost:11434');
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('stage-28-provider-local.png', { fullPage: false });

  await page.getByTestId('key-provider').selectOption('openai-compatible');
  const secret = ['sk', 'demo', 'secret', '1234567890wxyz'].join('-');
  await page.getByTestId('key-input').fill(secret);
  await page.getByTestId('key-save').click();
  await expect(page.getByTestId('key-status')).toContainText('••••wxyz');
  await expect(page.locator('body')).not.toContainText(secret);
  await page.getByTestId('payload-preview-button').click();
  await expect(page.getByTestId('payload-preview')).toContainText('api.openai.com');
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('stage-28-provider-key.png', { fullPage: false });
  await page.getByTestId('key-clear').click();
  await expect(page.getByTestId('key-status')).toContainText('کلید ذخیره نشده');
});
