import { expect, test } from '@playwright/test';

test.describe('WAR UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#battlefield')).toBeVisible();
    await expect(page.locator('#ui .panel')).toBeVisible();
  });

  test('UI buttons show hover feedback and expose selected control state', async ({ page }) => {
    const battlesTab = page.locator('[data-tab="battles"]');
    await battlesTab.hover();
    await expect(battlesTab).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.08)');

    await page.locator('[data-tab="controls"]').click();
    const redTeam = page.locator('[data-team="red"]');
    const blueTeam = page.locator('[data-team="blue"]');

    await blueTeam.click();
    await expect(blueTeam).toHaveClass(/active/);
    await expect(blueTeam).toHaveAttribute('aria-pressed', 'true');
    await expect(redTeam).not.toHaveClass(/active/);
    await expect(redTeam).toHaveAttribute('aria-pressed', 'false');

    const largerBrush = page.locator('[data-brush="4"]');
    await largerBrush.click();
    await expect(largerBrush).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-brush="1"]')).toHaveAttribute('aria-pressed', 'false');

    const removeMode = page.locator('[data-mode="remove"]');
    await removeMode.click();
    await expect(removeMode).toHaveClass(/active/);
    await expect(removeMode).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-mode="place"]')).not.toHaveClass(/active/);
    await expect(page.locator('[data-mode="place"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('tabs expose selection state and support arrow-key navigation', async ({ page }) => {
    const tabs = page.getByRole('tablist', { name: 'Game panels' });
    const controlsTab = page.getByRole('tab', { name: 'Controls' });
    const battlesTab = page.getByRole('tab', { name: 'Battles' });

    await expect(tabs).toBeVisible();
    await expect(controlsTab).toHaveAttribute('aria-selected', 'true');
    await expect(battlesTab).toHaveAttribute('aria-selected', 'false');

    await controlsTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(battlesTab).toBeFocused();
    await expect(battlesTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tab-battles')).toBeVisible();
    await expect(controlsTab).toHaveAttribute('tabindex', '-1');

    await page.keyboard.press('ArrowLeft');
    await expect(controlsTab).toBeFocused();
    await expect(controlsTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tab-controls')).toBeVisible();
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

  test('createUI removes its event listeners during cleanup', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const { createUI } = await import('/src/ui/ui.js');
      const root = document.createElement('div');
      document.body.append(root);
      const calls = { start: 0, preset: 0, benchmark: 0, change: 0, debug: 0 };
      const ui = createUI(root, {
        onStart: () => calls.start++,
        onLoadPreset: () => calls.preset++,
        onBenchLog: () => calls.benchmark++,
        onChange: () => calls.change++,
        onDebug: () => calls.debug++,
      });
      const originalTeam = ui.state.team;
      const originalDebug = ui.state.debug;

      ui.cleanup();
      root.querySelector('#start-btn')?.click();
      root.querySelector('[data-tab="battles"]')?.click();
      root.querySelector('[data-preset="frontline-500"]')?.click();
      root.querySelector('#bench-log-btn')?.click();
      root.querySelector('[data-team="blue"]')?.click();
      root.querySelector('#debug-btn')?.click();

      const resultAfterCleanup = {
        calls,
        teamUnchanged: ui.state.team === originalTeam,
        debugUnchanged: ui.state.debug === originalDebug,
      };
      root.remove();
      return resultAfterCleanup;
    });

    expect(result.calls).toEqual({ start: 0, preset: 0, benchmark: 0, change: 0, debug: 0 });
    expect(result.teamUnchanged).toBe(true);
    expect(result.debugUnchanged).toBe(true);
  });

  test('controls remain reachable on short viewports', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 360 });
    const panel = page.locator('#ui .panel');

    await page.locator('[data-tab="battles"]').click();
    await expect(panel).toHaveCSS('overflow-y', 'auto');

    const dimensions = await panel.evaluate(element => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      maxHeight: getComputedStyle(element).maxHeight,
    }));
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
    expect(dimensions.maxHeight).not.toBe('none');

    await panel.evaluate(element => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(page.locator('#bench-log-btn')).toBeInViewport();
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
