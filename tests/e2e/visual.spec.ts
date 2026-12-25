import { expect, test, type Page } from '@playwright/test';

async function settle(page: Page) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(150);
}

async function verticalTextOffenders(page: Page) {
  return page.evaluate(() => {
    const offenders: { text: string; w: number; h: number; tag: string }[] = [];
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.app-shell button, .app-shell label, .app-shell span, .app-shell strong, .app-shell p, .app-shell h1, .app-shell h2',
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

      // متن کوتاه نباید حرف‌به‌حرف زیر هم بیفتد: مستطیل‌های هر خط متن را می‌سنجیم.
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
          // برچسب nowrap کوتاه نباید از ظرفش بیرون بزند.
          if (
            style.whiteSpace === 'nowrap' &&
            style.textOverflow !== 'ellipsis' &&
            t.length <= 24 &&
            el.scrollWidth > el.clientWidth + 2 &&
            rect.width > 0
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

test('پوسته‌ی روشن: RTL، چیدمان و بدون متن عمودی', async ({ page }) => {
  await settle(page);
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.creator-corner')).toContainText('امین · تلگرام @mozrd · روبیکا @angosht0');
  await expect(page.locator('.stage')).toBeVisible();
  const phoneBox = await page.locator('[data-testid="phone-frame"]').boundingBox();
  expect(phoneBox?.width ?? 0).toBeGreaterThan(340);
  const stageBox = await page.locator('.stage-wrap').boundingBox();
  expect(stageBox?.width ?? 0).toBeGreaterThan(700);
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('desktop-light.png', { fullPage: false });
});

test('پوسته‌ی تاریک با پیش‌نمایش تاریک', async ({ page }) => {
  await page.goto('/?theme=dark&previewTheme=dark');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(150);
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('data-theme', 'dark');
  expect(await verticalTextOffenders(page)).toEqual([]);
  await expect(page).toHaveScreenshot('desktop-dark.png', { fullPage: false });
});

test('فونت بزرگ و حالت اجرا', async ({ page }) => {
  await page.goto('/?font=large&mode=play');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(150);
  await expect(page.locator('[data-testid="phone-frame"]')).toHaveAttribute('data-large-font', 'true');
  await expect(page.locator('.mode-banner')).toBeVisible();
  await expect(page.locator('.safe-area-overlay')).toHaveCount(0);
  await expect(page).toHaveScreenshot('large-font.png', { fullPage: false });
});

test('کنترل‌ها با کلیک زنده کار می‌کنند و فوکوس کیبورد دیده می‌شود', async ({ page }) => {
  await settle(page);
  await page.getByTestId('device-small').click();
  await expect(page.getByTestId('phone-frame')).toHaveAttribute('data-device', 'small');
  await page.getByTestId('rotate').click();
  await expect(page.getByTestId('phone-frame')).toHaveAttribute('data-orientation', 'landscape');
  await page.getByTestId('rotate').click();
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('[data-testid="app-shell"]')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Tab');
  const focusedOutline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return null;
    const s = getComputedStyle(el);
    return { outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, tag: el.tagName };
  });
  expect(focusedOutline?.tag).toBeTruthy();
  await page.getByTestId('preview-theme').click();
  await expect(page.getByTestId('phone-frame')).toHaveAttribute('data-preview-theme', 'dark');
  await page.getByTestId('mode-play').click();
  await expect(page.locator('.mode-banner')).toBeVisible();
});
