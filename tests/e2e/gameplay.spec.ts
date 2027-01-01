import { test, expect } from '@playwright/test';

test.describe('WAR Gameplay', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:5173');
    // Wait for the game to load
    await page.waitForSelector('#battlefield');
    await page.waitForSelector('#ui');
  });

  test('loads and shows deployment UI', async ({ page }) => {
    // Check that the UI panel is visible
    await expect(page.locator('.panel')).toBeVisible();
    await expect(page.locator('.title')).toHaveText('WAR SANDBOX');

    // Check tabs
    await expect(page.locator('[data-tab="controls"]')).toBeVisible();
    await expect(page.locator('[data-tab="battles"]')).toBeVisible();
  });

  test('can place soldiers in deployment phase', async ({ page }) => {
    const canvas = page.locator('#battlefield');

    // Click to place a red soldier
    await canvas.click({ position: { x: 100, y: 100 } });

    // Wait for the visible world-state update rather than using a fixed sleep.
    await expect
      .poll(() => page.evaluate(() => window.world?.stats?.().redTotal ?? 0))
      .toBeGreaterThan(0);
  });

  test('can switch to battles tab and load preset', async ({ page }) => {
    // Click Battles tab
    await page.click('[data-tab="battles"]');
    await expect(page.locator('#tab-battles')).toBeVisible();

    // Click a preset
    await page.click('[data-preset="skirmish-100"]');

    // Verify the preset has updated observable world state.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const stats = window.world?.stats?.();
          return (stats?.redTotal ?? 0) + (stats?.blueTotal ?? 0);
        })
      )
      .toBeGreaterThan(0);
  });

  test('can start battle and pause', async ({ page }) => {
    // Load a small preset first
    await page.click('[data-tab="battles"]');
    await page.click('[data-preset="skirmish-100"]');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const stats = window.world?.stats?.();
          return (stats?.redTotal ?? 0) + (stats?.blueTotal ?? 0);
        })
      )
      .toBeGreaterThan(0);

    // Return to Controls so the Start button is visible.
    await page.click('[data-tab="controls"]');
    await expect(page.locator('#tab-controls')).toBeVisible();

    // Start battle
    await page.click('#start-btn');

    // Check battle is running
    await expect(page.locator('#banner')).toContainText('Battle running');

    // Pause
    await page.click('#pause-btn');
    await expect(page.locator('#banner')).toContainText('Paused');

    // Resume
    await page.click('#pause-btn');
    await expect(page.locator('#banner')).toContainText('Battle running');
  });

  test('inspector shows unit details on click', async ({ page }) => {
    // Place a soldier and reuse the same canvas position when selecting it.
    const soldierPosition = { x: 200, y: 200 };
    await page.click('#battlefield', { position: soldierPosition });
    await expect
      .poll(() => page.evaluate(() => window.world?.stats?.().redTotal ?? 0))
      .toBeGreaterThan(0);

    // Start battle
    const startBtn = page.locator('#start-btn');
    if (await startBtn.isVisible()) {
      await page.click('#start-btn');
      await page.waitForTimeout(500);
    }

    // Read the soldier's current screen position so movement cannot make
    // this UI test click an obsolete deployment coordinate.
    const currentUnitPosition = await page.evaluate(() => {
      const canvas = document.querySelector('#battlefield');
      const world = window.world;
      if (!canvas || !world) {
        throw new Error('Battlefield or test world is unavailable');
      }

      const camera = window.camera;
      if (!camera) {
        throw new Error('Test camera is unavailable');
      }

      const rect = canvas.getBoundingClientRect();
      let bestPosition: { x: number; y: number } | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;

      for (let i = 0; i < world.count; i++) {
        if (!world.alive[i]) {
          continue;
        }
        const position = camera.worldToScreen(world.x[i], world.y[i]);
        if (
          position.x < 0 ||
          position.y < 0 ||
          position.x > rect.width ||
          position.y > rect.height
        ) {
          continue;
        }
        const dx = position.x - centerX;
        const dy = position.y - centerY;
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance) {
          bestDistance = distance;
          bestPosition = position;
        }
      }

      if (!bestPosition) {
        throw new Error('No visible living unit is available for the inspector test');
      }

      return bestPosition;
    });
    await page.click('#battlefield', { position: currentUnitPosition });
    await page.waitForTimeout(100);

    // Inspector should be visible
    const inspector = page.locator('#inspector');
    await expect(inspector).toBeVisible();
    await expect(inspector.locator('.title')).toContainText('UNIT INSPECTOR');
    await expect(inspector.locator('#insp-company')).toHaveText('Company 0');
    await expect(inspector.locator('#insp-company-role')).toHaveText('Leader');
    await expect(inspector.locator('#insp-company-leader')).toHaveText('Soldier #0');
    await expect(inspector.locator('#insp-archetype-icon')).toHaveText('⚔️');
    await expect(inspector.locator('#insp-company-leader-icon')).toHaveText('👑');

    await expect(inspector.locator('#insp-company-assigned')).toHaveText('1');
    await expect(inspector.locator('#insp-company-alive')).toHaveText('1');
    await expect(inspector.locator('#insp-company-status')).toHaveText('Present');

    await inspector.locator('.insp-head').evaluate(element => {
      (window as Window & { __testInspectorHead?: Element }).__testInspectorHead = element;
    });
    await page.waitForTimeout(100);
    const inspectorWasPreserved = await page.evaluate(
      () =>
        (window as Window & { __testInspectorHead?: Element }).__testInspectorHead ===
        document.querySelector('#inspector .insp-head')
    );
    expect(inspectorWasPreserved).toBe(true);
  });

  test('data integrity panel updates after start, reset and clear', async ({ page }) => {
    await page.click('#battlefield', { position: { x: 120, y: 120 } });
    await expect.poll(() => page.evaluate(() => window.world?.stats?.().redTotal ?? 0)).toBe(1);

    const button = page.locator('#integrity-btn');
    const panel = page.locator('#integrity-panel');
    await expect(panel).toBeHidden();
    await button.click();
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Company records: 0');
    await expect(panel).toContainText('Unassigned members: 1');

    await page.click('#start-btn');
    await expect(panel).toContainText('Company records: 1');
    await expect(panel).toContainText('Assigned members: 1');
    await expect(panel).toContainText('Leader references: 1 valid');
    await expect(panel).toContainText('0 vacant · 0 invalid');

    await page.click('#reset-btn');
    await expect(panel).toContainText('Company records: 0');
    await expect(panel).toContainText('Assigned members: 0');
    await expect(panel).toContainText('Unassigned members: 1');

    await page.click('#clear-btn');
    await expect(panel).toContainText('Unassigned members: 0');
    await button.click();
    await expect(panel).toBeHidden();
  });

  test('logs one benchmark report per click', async ({ page }) => {
    let reportCount = 0;
    page.on('console', message => {
      if (message.text().startsWith('=== WAR BENCHMARK ===')) {
        reportCount += 1;
      }
    });

    await page.click('[data-tab="battles"]');
    await page.click('#bench-log-btn');

    expect(reportCount).toBe(1);
  });
});
