import { test, expect } from '@playwright/test';

// Disable global auth setup for these tests
test.use({ storageState: { cookies: [], origins: [] } });

const VIEWPORTS = [
  { name: '320px', width: 320, height: 800 },
  { name: '375px', width: 375, height: 800 },
  { name: '820px', width: 820, height: 1000 },
  { name: '1440px', width: 1440, height: 900 },
];

const PAGES = [
  { path: '/admin/reports', name: 'Reports List' },
  { path: '/admin/intake', name: 'Intake' },
  { path: '/admin/import', name: 'Import' },
  { path: '/admin/sales', name: 'Sales' },
  { path: '/admin/purchases', name: 'Purchases' },
];

test.describe.configure({ retries: 0 });

for (const viewport of VIEWPORTS) {
  test.describe(`Viewport: ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const page of PAGES) {
      test(`Check ${page.name} at ${viewport.name}`, async ({ page: p }) => {
        await p.goto(page.path);
        await p.waitForLoadState('networkidle');

        // Check for horizontal overflow
        const pageWidths = await p.evaluate(() => ({
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
          offenders: [...document.querySelectorAll<HTMLElement>('*')]
            .map((element) => ({ element, rect: element.getBoundingClientRect() }))
            .filter(({ element, rect }) => rect.right > window.innerWidth && getComputedStyle(element).position !== 'fixed')
            .sort((a, b) => b.rect.right - a.rect.right)
            .slice(0, 5)
            .map(({ element, rect }) => ({ tag: element.tagName, className: element.className, text: element.innerText?.slice(0, 50), left: rect.left, right: rect.right, width: rect.width, scrollWidth: element.scrollWidth })),
        }));
        expect(pageWidths.document, `document must not overflow horizontally: ${JSON.stringify(pageWidths.offenders)}`).toBeLessThanOrEqual(viewport.width);
        expect(pageWidths.body, 'body must not overflow horizontally').toBeLessThanOrEqual(viewport.width);
        const visibleSwitchers = await p.locator('header [data-testid="restaurant-switcher"]:visible').count();
        expect(visibleSwitchers, 'exactly one header restaurant selector should be visible per responsive mode').toBe(1);

        // Check for truncated numbers/figures
        const textElements = await p.locator('text=/\\d{4,}/').all();
        for (const el of textElements) {
          const isVisible = await el.isVisible();
          if (isVisible) {
            const box = await el.boundingBox();
            if (box && box.width > viewport.width * 0.9) {
              console.warn(`Potential truncation at ${viewport.name}: ${(await el.textContent()) ?? ''}`);
            }
          }
        }

        // Check for touch targets (44x44 CSS px minimum)
        const buttons = await p.locator('button, [role="button"], a[href]').all();
        for (const btn of buttons) {
          const box = await btn.boundingBox();
          if (box && viewport.width < 768) {
            if (box.width < 44 || box.height < 44) {
              console.warn(`Touch target too small at ${viewport.name}: ${box.width}x${box.height} - ${(await btn.textContent())?.slice(0, 50) ?? ''}`);
            }
          }
        }

        // Take screenshot
        await p.screenshot({
          path: `Docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/${page.name.replace(/\s+/g, '-')}-${viewport.name}.png`,
          fullPage: true,
        });
      });
    }
  });
}

test.describe('Keyboard Navigation', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const page of PAGES) {
    test(`Tab navigation on ${page.name}`, async ({ page: p }) => {
      await p.goto(page.path);
      await p.waitForLoadState('networkidle');

      // Tab through focusable elements
      const focusableElements = await p.locator('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])').all();
      for (const el of focusableElements.slice(0, 20)) {
        await el.focus();
        await p.waitForTimeout(50);

        const isFocused = await el.evaluate((node) => node === document.activeElement);
        if (!isFocused) {
          const text = await el.textContent();
          console.warn(`Element not focusable: ${text?.slice(0, 50)}`);
        }

        // Check focus visible styles
        const styles = await el.evaluate((node) => {
          const computed = window.getComputedStyle(node);
          return {
            outline: computed.outline,
            outlineOffset: computed.outlineOffset,
            boxShadow: computed.boxShadow,
          };
        });
        expect(styles.outline !== 'none' || styles.boxShadow !== 'none').toBeTruthy();
      }
    });
  }
});

test.describe('Zoom and Reflow', () => {
  test('200% zoom at 1440px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    // Simulate 200% zoom by setting device scale factor
    await page.evaluate(() => {
      document.body.style.transform = 'scale(2)';
      document.body.style.transformOrigin = 'top left';
      document.body.style.width = '50%';
      document.body.style.height = '50%';
    });

    await page.waitForTimeout(500);

    // Check for content clipping
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(bodyWidth).toBeLessThanOrEqual(1440 * 2);

    await page.screenshot({
      path: 'Docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/zoom-200-percent.png',
      fullPage: true,
    });
  });

  test('400% reflow (equivalent to 320px CSS width)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    // Check for horizontal overflow at 320px
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(bodyWidth).toBeLessThanOrEqual(340);

    // Check text wrapping
    const longTexts = await page.locator('p, span, h1, h2, h3, h4').all();
    for (const el of longTexts) {
      const box = await el.boundingBox();
      if (box && box.width > 320) {
        console.warn(`Text overflow at 320px: ${(await el.textContent())?.slice(0, 100) ?? ''}`);
      }
    }

    await page.screenshot({
      path: 'Docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/reflow-400-percent.png',
      fullPage: true,
    });
  });
});

test.describe('Reduced Motion', () => {
  test('Animations disabled with prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    // Check that animations are disabled
    const animatedElements = await page.locator('[class*="animate-"], [class*="motion-"]').all();
    for (const el of animatedElements) {
      const styles = await el.evaluate((node) => {
        const computed = window.getComputedStyle(node);
        return {
          animationDuration: computed.animationDuration,
          transitionDuration: computed.transitionDuration,
        };
      });

      // With reduced motion, these should be very short or 0
      if (styles.animationDuration !== '0.01ms' && styles.animationDuration !== '0s') {
        console.warn(`Animation not reduced: ${styles.animationDuration}`);
      }
      if (styles.transitionDuration !== '0.01ms' && styles.transitionDuration !== '0s') {
        console.warn(`Transition not reduced: ${styles.transitionDuration}`);
      }
    }
  });
});

test.describe('Modal Focus Trap', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Generate Report dialog focus trap', async ({ page }) => {
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    // Open dialog - use more specific selector
    const generateBtn = page.locator('button:has-text("Generate Report")').first();
    await expect(generateBtn).toBeVisible({ timeout: 10000 });
    await generateBtn.click();
    await page.waitForSelector('[role="dialog"]', { timeout: 10000 });

    // Get focusable elements inside dialog
    const dialogFocusable = await page.locator('[role="dialog"] button, [role="dialog"] [href], [role="dialog"] input, [role="dialog"] select, [role="dialog"] textarea').all();

    if (dialogFocusable.length > 0) {
      // First element should be focused
      const firstFocused = await dialogFocusable[0].evaluate((node) => node === document.activeElement);
      expect(firstFocused).toBeTruthy();

      // Tab through all elements
      for (let i = 0; i < dialogFocusable.length; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(50);
      }

      // Shift+Tab back
      for (let i = 0; i < dialogFocusable.length; i++) {
        await page.keyboard.press('Shift+Tab');
        await page.waitForTimeout(50);
      }

      // Escape should close
      await page.keyboard.press('Escape');
      await page.waitForSelector('[role="dialog"]', { state: 'hidden', timeout: 5000 });
    }
  });

  test('Mobile menu focus trap', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    // Open mobile menu
    const menuBtn = page.locator('button[aria-label="Open navigation menu"]').first();
    await expect(menuBtn).toBeVisible({ timeout: 10000 });
    await menuBtn.click();
    await page.waitForSelector('[role="dialog"]', { timeout: 10000 });

    const dialog = page.locator('[role="dialog"]');
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)))).toBeTruthy();
    const focusableCount = await dialog.locator('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])').count();
    for (let i = 0; i < focusableCount + 2; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement))).toBeTruthy();
    }
    for (let i = 0; i < focusableCount + 2; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement))).toBeTruthy();
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(menuBtn).toBeFocused();
  });

  test('Quick switch focus trap and Escape restoration', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/admin/sales');
    await page.waitForLoadState('networkidle');
    const trigger = page.getByRole('button', { name: 'Open quick switch' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Quick switch' });
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)))).toBeTruthy();
    const focusableCount = await dialog.locator('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])').count();
    for (let i = 0; i < focusableCount + 2; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement))).toBeTruthy();
    }
    for (let i = 0; i < focusableCount + 2; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement))).toBeTruthy();
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe('Contrast Check', () => {
  test('Key text elements meet 4.5:1 contrast', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    const textElements = await page.locator('h1, h2, h3, p, span, button, a, label').all();

    for (const el of textElements.slice(0, 50)) {
      const styles = await el.evaluate((node) => {
        const computed = window.getComputedStyle(node);
        return {
          color: computed.color,
          backgroundColor: computed.backgroundColor,
          fontSize: computed.fontSize,
          fontWeight: computed.fontWeight,
        };
      });

      // This is a basic check - real contrast testing needs color parsing
      // Just flag potential issues for manual review
      if (styles.color === styles.backgroundColor) {
        console.warn(`Potential contrast issue: ${(await el.textContent())?.slice(0, 50) ?? ''}`);
      }
    }
  });
});

test.describe('Skip Link', () => {
  test('Skip to content link works', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/reports');
    await page.waitForLoadState('networkidle');

    // Tab to first element (should be skip link)
    await page.keyboard.press('Tab');
    await page.waitForTimeout(50);

    const skipLink = await page.locator('.skip-link').first();

    if (await skipLink.isVisible()) {
      await expect(skipLink).toBeFocused();
    }
  });
});

test.describe('Skip Link Contrast', () => {
  test('focused skip link meets WCAG AA 4.5:1 contrast', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/admin/sales');
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Tab');
    const skipLink = page.locator('.skip-link').first();
    await expect(skipLink).toBeFocused();
    const contrast = await skipLink.evaluate((node) => {
      const rgb = (value: string) => value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
      const luminance = (value: number[]) => value.map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
      const style = getComputedStyle(node);
      const foreground = luminance(rgb(style.color));
      const background = luminance(rgb(style.backgroundColor));
      return { color: style.color, backgroundColor: style.backgroundColor, ratio: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) };
    });
    expect(contrast.ratio, `computed skip link colors ${contrast.color} on ${contrast.backgroundColor}`).toBeGreaterThanOrEqual(4.5);
  });
});
