import { expect, test, type Page } from '@playwright/test';

async function settle(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(180);
}

async function verticalTextOffenders(page: Page) {
  return page.evaluate(() => {
    const offenders: { text: string; w: number; h: number; tag: string }[] = [];
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.app-shell button, .app-shell label, .app-shell span, .app-shell strong, .app-shell p, .app-shell h1, .app-shell h2, .app-shell .pvc-text',
      ),
    );
    for (const el of elements) {
      const text = (el.textContent ?? '').trim();
      if (!text || text.length < 2) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const fontSize = parseFloat(style.fontSize) || 12;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const t = (node.textContent ?? '').trim();
        if (t.length >= 2) {
          const range = document.createRange();
          range.selectNodeContents(node);
          const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
          if (t.length <= 24 && rects.length > 1) {
            const stacked = rects.filter((r) => r.width < fontSize * 1.4).length;
            if (stacked >= 2) {
              offenders.push({
                text: t.slice(0, 30),
                w: Math.round(rects[0].width),
                h: Math.round(rects.length * fontSize),
                tag: el.tagName,
              });
              break;
            }
          }
          if (
            style.whiteSpace === 'nowrap' &&
            style.textOverflow !== 'ellipsis' &&
            t.length <= 24 &&
            el.scrollWidth > el.clientWidth + 2 &&
            rect.width > 0 &&
            !el.closest('.pvc-scroll')
          ) {
            offenders.push({ text: t.slice(0, 30), w: el.scrollWidth, h: el.clientHeight, tag: el.tagName });
            break;
          }
        }
        node = walker.nextNode();
      }
    }
    return offenders;
  });
}

test('پوسته‌ی روشن و پیش‌نمایش زنده‌ی IR', async ({ page }) => {
  await settle(page);
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.creator-corner')).toContainText('امین · تلگرام @mozrd · روبیکا @angosht0');
  const preview = page.locator('[data-testid="preview-ir"]');
  await expect(preview).toHaveAttribute('data-page', 'page_home');
  await expect(preview).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.pvc-topbar-title')).toHaveText('فروشگاه نمونه');
  await expect(page.locator('.pvc-list-row')).toHaveCount(3);
  await expect(preview.getByText('۱۸۵٬۰۰۰ تومان')).toBeVisible();
  const phoneBox = await page.locator('[data-testid="phone-frame"]').boundingBox();
  expect(phoneBox?.width ?? 0).toBeGreaterThan(340);
  const stageBox = await page.locator('.stage-wrap').boundingBox();
  expect(stageBox?.width ?? 0).toBeGreaterThan(700);
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('desktop-light.png', { fullPage: false });
});

test('پوسته‌ی تاریک با پیش‌نمایش تاریک', async ({ page }) => {
  await settle(page, '/?theme=dark&previewTheme=dark');
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('data-theme', 'dark');
  const preview = page.locator('[data-testid="preview-ir"]');
  await expect(preview).toHaveAttribute('data-page', 'page_home');
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('desktop-dark.png', { fullPage: false });
});

test('فونت بزرگ، حالت اجرا و نبود حریم امن', async ({ page }) => {
  await settle(page, '/?font=large&mode=play');
  await expect(page.locator('[data-testid="phone-frame"]')).toHaveAttribute('data-large-font', 'true');
  await expect(page.locator('.mode-banner')).toBeVisible();
  await expect(page.locator('.safe-area-overlay')).toHaveCount(0);
  await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-mode', 'play');
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('large-font.png', { fullPage: false });
});

test('حالت‌های خالی، بارگذاری و خطا در پیش‌نمایش', async ({ page }) => {
  await settle(page);
  const toggle = page.getByTestId('scenario-toggle');
  await toggle.click();
  await expect(page.locator('[data-state="empty"]')).toBeVisible();
  await expect(page).toHaveScreenshot('scenario-empty.png', { fullPage: false });
  await toggle.click();
  await expect(page.locator('[data-state="loading"]')).toBeVisible();
  await expect(page.locator('.pvc-skeleton')).toHaveCount(2);
  await toggle.click();
  await expect(page.locator('[data-state="error"]')).toBeVisible();
  await page.getByRole('button', { name: 'تلاش دوباره' }).click();
  await expect(page.locator('.pvc-list-row')).toHaveCount(3);
  await expect(toggle).toHaveAttribute('data-scenario', 'normal');
});

test('بازرس باز و پالت روی بوم', async ({ page }) => {
  await settle(page);
  await page.locator('[data-pnode="hero_title"]').click();
  await expect(page.getByTestId('inspector-panel')).toBeVisible();
  await expect(page.getByTestId('side-tab-inspector')).toHaveAttribute('aria-selected', 'true');
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('builder-inspector.png', { fullPage: false });
});

test('کشیدن‌ورهاکردن، بازرس، حذف با تأیید و Undo', async ({ page }) => {
  await settle(page);
  const preview = page.locator('[data-testid="preview-ir"]');

  // کشیدن متن از پالت روی جعبه‌ی هیرو
  await page.getByTestId('palette-text').dragTo(page.locator('[data-pnode="hero"]'));
  await expect(preview.getByText('متن تازه')).toBeVisible();
  await expect(page.getByTestId('inspector-panel')).toContainText('cmp_text_1');
  await page.getByTestId('undo').click();
  await expect(preview.getByText('متن تازه')).toHaveCount(0);
  await page.getByTestId('redo').click();
  await expect(preview.getByText('متن تازه')).toBeVisible();

  // ویرایش متن با بازرس
  await page.getByTestId('page-pill-page_home').click();
  await preview.locator('[data-pnode="hero_title"]').click();
  const textArea = page.getByTestId('inspector-panel').getByRole('textbox', { name: 'متن', exact: true });
  await textArea.fill('چای و خوراکی تازه');
  await textArea.press('Enter');
  await expect(preview.getByText('چای و خوراکی تازه')).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(preview.getByText('چای و خوراکی‌های خانه')).toBeVisible();

  // حذف با تأیید و برگشت
  await preview.locator('[data-pnode="promo"]').click();
  await page.getByTestId('insp-delete').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await expect(page.getByTestId('confirm-dialog')).toContainText('حذف');
  await page.getByTestId('confirm-cancel').click();
  await expect(preview.getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان')).toBeVisible();
  await page.getByTestId('insp-delete').click();
  await page.getByTestId('confirm-ok').click();
  await expect(preview.getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان')).toHaveCount(0);
  await page.getByTestId('undo').click();
  await expect(preview.getByText('ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان')).toBeVisible();
});

test('کنترل‌ها، انتخاب جزء و مسیر Play فرم کار می‌کنند', async ({ page }) => {
  await settle(page);
  await page.getByTestId('device-small').click();
  await expect(page.getByTestId('phone-frame')).toHaveAttribute('data-device', 'small');
  await page.getByTestId('rotate').click();
  await expect(page.getByTestId('phone-frame')).toHaveAttribute('data-orientation', 'landscape');
  await page.getByTestId('rotate').click();
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('preview-theme').click();
  await expect(page.getByTestId('phone-frame')).toHaveAttribute('data-preview-theme', 'dark');

  // ویرایش: جابه‌جایی صفحه و انتخاب جزء
  await page.getByTestId('page-pill-page_products').click();
  await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', 'page_products');
  await expect(page.locator('.pvc-grid .pvc-list-row')).toHaveCount(3);
  await page.getByTestId('page-pill-page_home').click();
  await page.locator('.pvc-topbar-title').click();
  await expect(page.getByTestId('inspector-panel')).toBeVisible();
  await page.getByTestId('side-tab-agent').click();
  await expect(page.getByRole('complementary', { name: 'ایجنت اندیا' })).toBeVisible();

  // اجرا: مسیر خرید تا فرم و اعتبارسنجی و ثبت
  await page.getByTestId('mode-play').click();
  await expect(page.locator('.mode-banner')).toBeVisible();
  await page.getByRole('button', { name: /فرم سفارش سریع/ }).click();
  await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', 'page_form');
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await expect(page.getByText('نامت را بنویس')).toBeVisible();
  await page.getByLabel('نام و نام خانوادگی').fill('سارا محمدی');
  await page.getByLabel('شماره موبایل').fill('۰۹۱۲۱۲۳۴۵۶۷');
  await page.getByRole('button', { name: 'ثبت سفارش' }).click();
  await expect(page.getByText('سفارش ثبت شد')).toBeVisible();
  await expect(page.getByTestId('preview-toast')).toContainText('سفارش‌ات گرفتیم');
});
