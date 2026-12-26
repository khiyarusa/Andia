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
            // متن حرف‌عمودی یعنی باریک‌بودن و چند سطر جدا؛ تکه‌های bidi در یک سطر باگ نیستند.
            const narrow = rects.filter((r) => r.width < fontSize * 1.4);
            const rows = new Set(narrow.map((r) => Math.round(r.top)));
            if (narrow.length >= 2 && rows.size >= 2) {
              offenders.push({ text: t.slice(0, 30), w: Math.round(rects[0].width), h: Math.round(rows.size * fontSize), tag: el.tagName });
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

async function play(page: Page) {
  await page.getByTestId('mode-play').click();
  await expect(page.locator('.mode-banner')).toBeVisible();
}

test('پوسته‌ی روشن با قالب فروشگاه روی IR', async ({ page }) => {
  await settle(page);
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.creator-corner')).toContainText('امین · تلگرام @mozrd · روبیکا @angosht0');
  await expect(page.locator('.page-pill')).toHaveCount(5);
  const preview = page.locator('[data-testid="preview-ir"]');
  await expect(preview).toHaveAttribute('data-page', 'page_home');
  await expect(page.locator('.pvc-topbar-title')).toHaveText('فروشگاه نمونه');
  await expect(page.locator('.pvc-list-row')).toHaveCount(4);
  await expect(preview.getByText('۱۸۵٬۰۰۰ تومان')).toBeVisible();
  const phoneBox = await page.locator('[data-testid="phone-frame"]').boundingBox();
  expect(phoneBox?.width ?? 0).toBeGreaterThan(340);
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
  await expect(page.locator('.pvc-list-row')).toHaveCount(4);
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
  const promoText = 'سفارش‌های بالای ۵۰۰ هزار تومان رایگان می‌رسد.';

  await page.getByTestId('palette-text').dragTo(page.locator('[data-pnode="hero"]'));
  await expect(preview.getByText('متن تازه')).toBeVisible();
  await expect(page.getByTestId('inspector-panel')).toContainText('cmp_text_1');
  await page.getByTestId('undo').click();
  await expect(preview.getByText('متن تازه')).toHaveCount(0);
  await page.getByTestId('redo').click();
  await expect(preview.getByText('متن تازه')).toBeVisible();

  await page.getByTestId('page-pill-page_home').click();
  await preview.locator('[data-pnode="hero_title"]').click();
  const textArea = page.getByTestId('inspector-panel').getByRole('textbox', { name: 'متن', exact: true });
  await textArea.fill('چای و خوراکی تازه');
  await textArea.press('Enter');
  await expect(preview.getByText('چای و خوراکی تازه')).toBeVisible();
  await page.getByTestId('undo').click();
  await expect(preview.getByText('چای و خوراکی‌های خانه')).toBeVisible();

  await preview.locator('[data-pnode="promo"]').click();
  await page.getByTestId('insp-delete').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await expect(page.getByTestId('confirm-dialog')).toContainText('حذف');
  await page.getByTestId('confirm-cancel').click();
  await expect(preview.getByText(promoText)).toBeVisible();
  await page.getByTestId('insp-delete').click();
  await page.getByTestId('confirm-ok').click();
  await expect(preview.getByText(promoText)).toHaveCount(0);
  await page.getByTestId('undo').click();
  await expect(preview.getByText(promoText)).toBeVisible();
});

test('کنترل‌ها، بازرس، ایجنت و قالب‌ها', async ({ page }) => {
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

  await page.getByTestId('page-pill-page_products').click();
  await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', 'page_products');
  await expect(page.locator('.pvc-grid .pvc-list-row')).toHaveCount(6);
  await page.getByTestId('page-pill-page_home').click();
  await page.locator('.pvc-topbar-title').click();
  await expect(page.getByTestId('inspector-panel')).toBeVisible();
  await page.getByTestId('side-tab-agent').click();
  await expect(page.getByRole('complementary', { name: 'ایجنت اندیا' })).toBeVisible();

  await page.getByTestId('rail-templates').click();
  const dialog = page.getByTestId('template-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('فروشگاه کوچک');
  await page.getByTestId('template-apply').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-ok').click();
  await expect(page.locator('[data-testid="preview-ir"]')).toHaveAttribute('data-page', 'page_home');
});

test('مسیر کامل خرید در Play: سبد خالی تا ثبت سفارش', async ({ page }) => {
  await settle(page);
  await play(page);
  const preview = page.locator('[data-testid="preview-ir"]');
  const nav = preview.getByRole('navigation', { name: 'ناوبری برنامه' });

  await nav.getByRole('button', { name: /سبد/ }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_cart');
  await expect(preview.getByText('سبدت هنوز خالی است')).toBeVisible();
  await preview.getByRole('button', { name: /دیدن کالاها/ }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_products');

  await preview.locator('.pvc-grid .pvc-list-row').filter({ hasText: 'عسل کوهی' }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_product');
  await expect(preview.locator('[data-pnode="detail_name"]')).toHaveText('عسل کوهی');
  await expect(preview.locator('[data-pnode="detail_price"]')).toHaveText('۳۲۰٬۰۰۰ تومان');
  await preview.getByRole('button', { name: /افزودن به سبد/ }).click();
  await expect(page.getByTestId('preview-toast')).toContainText('به سبد اضافه شد');
  await preview.getByRole('button', { name: /دیدن سبد/ }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_cart');
  await expect(page.getByTestId('cart-total')).toHaveText('۳۲۰٬۰۰۰ تومان');
  await page.getByRole('button', { name: 'زیاد کردن' }).click();
  await expect(page.getByTestId('qty-prod_honey')).toHaveText('۲');
  await expect(page.getByTestId('cart-total')).toHaveText('۶۴۰٬۰۰۰ تومان');
  await preview.getByRole('button', { name: /ادامه‌ی سفارش/ }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_order');

  await preview.getByRole('button', { name: 'ثبت سفارش' }).click();
  await expect(preview.getByText('نام و نام خانوادگی‌ات را بنویس.')).toBeVisible();
  await expect(preview.getByText('شماره موبایلت را بنویس.')).toBeVisible();
  await expect(preview.getByText('نشانی کامل را بنویس.')).toBeVisible();

  await preview.getByLabel('نام و نام خانوادگی').fill('سارا محمدی');
  await preview.getByLabel('شماره موبایل').fill('0912');
  await preview.getByLabel('نشانی کامل').fill('تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲');
  await preview.getByRole('button', { name: 'ثبت سفارش' }).click();
  await expect(preview.getByText('شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.')).toBeVisible();

  await preview.getByLabel('شماره موبایل').fill('۰۹۱۲۱۲۳۴۵۶۷');
  await preview.getByLabel('روش تحویل').selectOption('express');
  await preview.getByRole('button', { name: 'ثبت سفارش' }).click();
  await expect(preview.locator('.pvc-card-title')).toHaveText('سفارش ثبت شد');
  await expect(preview.getByRole('button', { name: 'ثبت سفارش' })).toHaveCount(0);
  await preview.getByRole('button', { name: /بازگشت به فروشگاه/ }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_home');
  const nav2 = preview.getByRole('navigation', { name: 'ناوبری برنامه' });
  await nav2.getByRole('button', { name: /سبد/ }).click();
  await expect(preview.getByText('سبدت هنوز خالی است')).toBeVisible();
});

test('ایجنت زنده: بنر تخفیف، Diff، چشم و برگشت + BYOK', async ({ page }) => {
  await settle(page);
  const preview = page.locator('[data-testid="preview-ir"]');
  await page.getByTestId('rail-agent').click();
  await expect(page.getByTestId('rail-agent')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('agent-suggestion-0').click();
  await expect(page.getByTestId('agent-plan')).toBeVisible();
  await expect(page.getByTestId('agent-stop')).toBeVisible();
  await expect(page.locator('[data-testid="agent-step"][data-status="done"]')).toHaveCount(2, { timeout: 9000 });
  await expect(preview.getByText('امروز ۱۰٪ تخفیف روی همه‌ی کالاها')).toBeVisible();
  await expect(page.getByTestId('agent-plan')).toHaveClass(/agent-plan/);
  await expect(page.getByTestId('agent-diff')).toBeVisible();
  await expect(page.getByTestId('agent-eye')).toBeVisible({ timeout: 9000 });
  const eyeShot = page.getByTestId('agent-eye-shot');
  await expect(eyeShot).toBeVisible({ timeout: 9000 });
  await expect
    .poll(() => eyeShot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 9000 })
    .toBe(true);
  await expect(page.getByTestId('agent-eye')).toContainText('درخت UI:');
  await page.waitForTimeout(200);
  await expect(page).toHaveScreenshot('agent-action.png', { fullPage: false });

  await page.getByTestId('agent-revert').click();
  await expect(preview.getByText('امروز ۱۰٪ تخفیف روی همه‌ی کالاها')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expect(page.getByTestId('agent-messages')).toContainText('برگشت داده شد');

  // BYOK: کلید فقط ماسک‌شده دیده می‌شود
  await page.getByTestId('agent-key-button').click();
  await expect(page.getByTestId('key-box')).toContainText('کلید ذخیره نشده');
  const secret = ['sk', 'demo', 'secret', '1234567890abcd'].join('-');
  await page.getByTestId('key-input').fill(secret);
  await page.getByTestId('key-save').click();
  await expect(page.getByTestId('key-status')).toContainText('••••abcd');
  await expect(page.locator('body')).not.toContainText(secret);
  await page.getByTestId('key-clear').click();
  await expect(page.getByTestId('key-status')).toContainText('کلید ذخیره نشده');
  await page.getByTestId('key-box').getByRole('button', { name: 'بستن' }).click();
  await expect(page.getByTestId('key-box')).toHaveCount(0);
});

test('توقف وسط کار ایجنت، دستور مخرب و ورودی آزاد', async ({ page }) => {
  await settle(page);
  await page.getByTestId('rail-agent').click();
  await page.getByTestId('agent-suggestion-1').click();
  await expect(page.locator('[data-testid="agent-step"][data-status="done"]')).toHaveCount(1, { timeout: 5000 });
  await page.getByTestId('agent-stop').click();
  await expect(page.getByTestId('agent-status')).toContainText('متوقف شد');
  await expect(page.locator('[data-testid="agent-step"][data-status="stopped"]')).toHaveCount(1);
  await expect(page.getByTestId('agent-revert')).toBeVisible();
  await page.getByTestId('agent-revert').click();
  await expect(page.getByTestId('undo')).toBeDisabled();

  await page.getByTestId('agent-input').fill('همه‌ی کالاها را حذف کن');
  await page.getByTestId('agent-send').click();
  await expect(page.getByTestId('agent-messages')).toContainText('حذف و تغییر مخرب را خودم انجام نمی‌دهم');
  await expect(page.getByTestId('agent-plan')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toBeDisabled();
});

test('اسکرین‌شات صفحه‌های فروشگاه: جزئیات، سبد، سفارش و موفقیت', async ({ page }) => {
  await settle(page);
  await play(page);
  const preview = page.locator('[data-testid="preview-ir"]');
  await preview.getByRole('button', { name: /دیدن کالاها/ }).click();
  await preview.locator('.pvc-grid .pvc-list-row').filter({ hasText: 'عسل کوهی' }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_product');
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('shop-detail.png', { fullPage: false });

  await preview.getByRole('button', { name: /افزودن به سبد/ }).click();
  await preview.getByRole('button', { name: /دیدن سبد/ }).click();
  await page.getByRole('button', { name: 'زیاد کردن' }).click();
  await page.waitForTimeout(2800);
  await expect(page).toHaveScreenshot('shop-cart.png', { fullPage: false });

  await preview.getByRole('button', { name: /ادامه‌ی سفارش/ }).click();
  await expect(preview).toHaveAttribute('data-page', 'page_order');
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('shop-order.png', { fullPage: false });

  await preview.getByLabel('نام و نام خانوادگی').fill('سارا محمدی');
  await preview.getByLabel('شماره موبایل').fill('۰۹۱۲۱۲۳۴۵۶۷');
  await preview.getByLabel('نشانی کامل').fill('تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲');
  await preview.getByRole('button', { name: 'ثبت سفارش' }).click();
  await expect(preview.locator('.pvc-card-title')).toHaveText('سفارش ثبت شد');
  await page.waitForTimeout(2800);
  await expect(page).toHaveScreenshot('shop-success.png', { fullPage: false });
});

test('پنل خروجی: کد Kotlin، APK واقعی و Doctor با اسکرین‌شات طلایی', async ({ page }) => {
  await settle(page);
  await page.getByTestId('open-export').click();
  const dialog = page.getByTestId('export-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('export-code-panel')).toContainText(
    'کد تولیدشده قطعی است؛ هر صفحه و جزء IR یک Composable خوانا دارد',
  );
  await expect(page.getByTestId('code-view')).toContainText('fun HomeScreen(state: AppState)');
  await expect(page.getByTestId('source-file-Theme.kt')).toBeVisible();
  await page.waitForTimeout(250);
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('export-code.png', { fullPage: false });

  await page.getByTestId('source-file-Theme.kt').click();
  await expect(page.getByTestId('code-view')).toContainText('data class AndiaPalette');

  await page.getByTestId('export-tab-apk').click();
  const apkPanel = page.getByTestId('export-apk-panel');
  await expect(apkPanel).toContainText('فروشگاه نمونه');
  await expect(apkPanel).toContainText('تست‌شده روی شبیه‌ساز');
  await expect(apkPanel).toContainText('اجرای اول بدون کرش');
  await expect(apkPanel).toContainText('مسیر خرید تا ثبت سفارش');
  await expect(apkPanel.getByTestId('download-apk')).toHaveAttribute('href', '/andia-shop-debug.apk');
  await page.waitForTimeout(200);
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('export-apk.png', { fullPage: false });

  await page.getByTestId('export-tab-doctor').click();
  const doctorPanel = page.getByTestId('export-doctor-panel');
  await expect(doctorPanel).toContainText('JDK 17');
  await expect(doctorPanel).toContainText('Gradle 9.8.1');
  await expect(doctorPanel).toContainText('Android Platform 37.2');
  await expect(doctorPanel).toContainText('بدون رضایت تو هیچ دانلودی شروع نمی‌شود');
  await page.waitForTimeout(200);
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('export-doctor.png', { fullPage: false });

  await page.getByTestId('export-close').click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('open-export').click();
  await page.getByTestId('export-tab-apk').click();
  await expect(page.getByTestId('export-apk-panel')).toBeVisible();
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot('export-apk-dark.png', { fullPage: false });
});
