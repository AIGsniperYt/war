import { expect, test } from '@playwright/test';

test.describe('WAR UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#battlefield')).toBeVisible();
    await expect(page.locator('#ui .panel')).toBeVisible();
  });

  test('UI buttons show hover feedback and expose selected state', async ({ page }) => {
    const battlesTab = page.locator('[data-tab="battles"]');
    await battlesTab.hover();
    await expect(battlesTab).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.08)');

    const controlsTab = page.locator('[data-tab="controls"]');
    await expect(controlsTab).toHaveAttribute('role', 'tab');
    await expect(controlsTab).toHaveAttribute('aria-selected', 'true');
    await expect(battlesTab).toHaveAttribute('aria-selected', 'false');

    const redTeam = page.locator('[data-team="red"]');
    const blueTeam = page.locator('[data-team="blue"]');
    await expect(redTeam).toHaveAttribute('aria-pressed', 'true');
    await expect(blueTeam).toHaveAttribute('aria-pressed', 'false');

    await blueTeam.click();
    await expect(blueTeam).toHaveClass(/active/);
    await expect(blueTeam).toHaveAttribute('aria-pressed', 'true');
    await expect(redTeam).not.toHaveClass(/active/);
    await expect(redTeam).toHaveAttribute('aria-pressed', 'false');

    const removeMode = page.locator('[data-mode="remove"]');
    await removeMode.click();
    await expect(removeMode).toHaveClass(/active/);
    await expect(removeMode).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-mode="place"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('tabs support arrow, Home and End keyboard navigation', async ({ page }) => {
    const controlsTab = page.locator('[data-tab="controls"]');
    const battlesTab = page.locator('[data-tab="battles"]');
    const controlsPanel = page.locator('#tab-controls');
    const battlesPanel = page.locator('#tab-battles');

    await controlsTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(battlesTab).toBeFocused();
    await expect(battlesTab).toHaveAttribute('aria-selected', 'true');
    await expect(battlesPanel).toBeVisible();
    await expect(controlsPanel).toBeHidden();

    await page.keyboard.press('Home');
    await expect(controlsTab).toBeFocused();
    await expect(controlsTab).toHaveAttribute('aria-selected', 'true');
    await expect(controlsPanel).toBeVisible();

    await page.keyboard.press('End');
    await expect(battlesTab).toBeFocused();
    await expect(battlesTab).toHaveAttribute('aria-selected', 'true');
  });

  test('Debug control toggles its UI and accessible state on and off', async ({ page }) => {
    const debugButton = page.locator('#debug-btn');

    await expect(debugButton).toHaveAttribute('aria-pressed', 'false');
    await debugButton.click();
    await expect(debugButton).toHaveClass(/active/);
    await expect(debugButton).toHaveAttribute('aria-pressed', 'true');

    await debugButton.click();
    await expect(debugButton).not.toHaveClass(/active/);
    await expect(debugButton).toHaveAttribute('aria-pressed', 'false');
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

  test('UI listeners stop responding after application cleanup', async ({ page }) => {
    await page.evaluate(async () => {
      const app = await import('/src/main.js');
      app.cleanup();
    });

    const debugButton = page.locator('#debug-btn');
    const controlsTab = page.locator('[data-tab="controls"]');
    const battlesTab = page.locator('[data-tab="battles"]');

    await debugButton.click();
    await expect(debugButton).toHaveAttribute('aria-pressed', 'false');

    await battlesTab.click();
    await expect(controlsTab).toHaveAttribute('aria-selected', 'true');
    await expect(battlesTab).toHaveAttribute('aria-selected', 'false');
    await expect(page.locator('#tab-controls')).toBeVisible();
    await expect(page.locator('#tab-battles')).toBeHidden();
  });

  test('controls remain scrollable and reachable on short viewports', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 360 });

    const panel = page.locator('.panel');
    await expect(panel).toHaveCSS('overflow-y', 'auto');
    await panel.evaluate(element => {
      element.scrollTop = element.scrollHeight;
    });

    await expect(page.locator('#tab-controls .help')).toBeInViewport();
  });

  test('unchanged UI markup is not rebuilt every frame', async ({ page }) => {
    await page.evaluate(() => {
      const counts = { stats: 0, perf: 0 };
      const observers: MutationObserver[] = [];
      const targets = [
        ['stats', document.querySelector('#stats')],
        ['perf', document.querySelector('#perf')],
      ] as const;

      for (const [name, target] of targets) {
        if (!(target instanceof HTMLElement)) {
          throw new Error(`Missing #${name} element`);
        }
        const observer = new MutationObserver(records => {
          counts[name] += records.filter(record => record.type === 'childList').length;
        });
        observer.observe(target, { childList: true, subtree: true });
        observers.push(observer);
      }

      const trackedWindow = window as Window & {
        __uiDomMutationCounts?: typeof counts;
        __uiDomMutationObservers?: MutationObserver[];
      };
      trackedWindow.__uiDomMutationCounts = counts;
      trackedWindow.__uiDomMutationObservers = observers;
    });

    // Sample multiple performance-report intervals; the canvas still renders every frame.
    await page.waitForTimeout(1200);

    const counts = await page.evaluate(() => {
      const trackedWindow = window as Window & {
        __uiDomMutationCounts?: { stats: number; perf: number };
      };
      return trackedWindow.__uiDomMutationCounts;
    });

    expect(counts).toBeDefined();
    expect(counts?.stats).toBeLessThanOrEqual(2);
    expect(counts?.perf).toBeLessThanOrEqual(4);
  });

  test('aggregate statistics are not recalculated every animation frame', async ({ page }) => {
    const statsCalls = await page.evaluate(async () => {
      const appWindow = window as Window & {
        world: { stats: () => unknown };
      };
      const world = appWindow.world;
      const originalStats = world.stats;
      let calls = 0;

      world.stats = function () {
        calls += 1;
        return originalStats.call(world);
      };

      await new Promise(resolve => window.setTimeout(resolve, 400));
      world.stats = originalStats;
      return calls;
    });

    expect(statsCalls).toBeGreaterThan(0);
    expect(statsCalls).toBeLessThanOrEqual(7);
  });

});
