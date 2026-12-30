import { expect, test } from '@playwright/test';

test.describe('WAR UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#battlefield')).toBeVisible();
    await expect(page.locator('#ui .panel')).toBeVisible();
  });

  test('UI buttons show hover feedback and selected control state', async ({ page }) => {
    const battlesTab = page.locator('[data-tab="battles"]');
    await battlesTab.hover();
    await expect(battlesTab).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.08)');

    await page.locator('[data-tab="controls"]').click();
    const redTeam = page.locator('[data-team="red"]');
    const blueTeam = page.locator('[data-team="blue"]');

    await blueTeam.click();
    await expect(blueTeam).toHaveClass(/active/);
    await expect(redTeam).not.toHaveClass(/active/);

    const removeMode = page.locator('[data-mode="remove"]');
    await removeMode.click();
    await expect(removeMode).toHaveClass(/active/);
    await expect(page.locator('[data-mode="place"]')).not.toHaveClass(/active/);
  });

  test('Debug control toggles its UI state on and off', async ({ page }) => {
    const debugButton = page.locator('#debug-btn');

    await debugButton.click();
    await expect(debugButton).toHaveClass(/active/);

    await debugButton.click();
    await expect(debugButton).not.toHaveClass(/active/);
  });

  test('cleanup cancels the scheduled animation frame', async ({ page }) => {
    await page.evaluate(() => {
      const trackedWindow = window as Window & {
        __cleanupCancelledFrames?: number[];
      };
      trackedWindow.__cleanupCancelledFrames = [];

      const nativeCancel = window.cancelAnimationFrame.bind(window);
      window.cancelAnimationFrame = handle => {
        trackedWindow.__cleanupCancelledFrames?.push(handle);
        nativeCancel(handle);
      };
    });

    await page.evaluate(async () => {
      const app = await import('/src/main.js');
      app.cleanup();
    });

    await expect
      .poll(() =>
        page.evaluate(() => {
          const trackedWindow = window as Window & {
            __cleanupCancelledFrames?: number[];
          };
          return trackedWindow.__cleanupCancelledFrames?.length ?? 0;
        })
      )
      .toBeGreaterThan(0);
  });
});
