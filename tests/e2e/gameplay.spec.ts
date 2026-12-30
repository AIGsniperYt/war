[36;1mcat /tmp/formatted-gameplay.spec.ts[0m
shell: /usr/bin/bash -e {0}
##[endgroup]
--- styles.css (Prettier output) ---
:root {
  --bg: #141821;
  --panel: rgba(20, 24, 33, 0.88);
  --panel-border: rgba(255, 255, 255, 0.08);
  --text: #e7ebf3;
  --muted: #98a3b3;
  --red: #ff5f6d;
  --blue: #5da9ff;
  --accent: #c9d4e3;
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  height: 100%;
  overflow: hidden;
  background: var(--bg);
  color: var(--text);
  font-family:
    Inter,
    ui-sans-serif,
    system-ui,
    -apple-system,
    Segoe UI,
    Roboto,
    Helvetica,
    Arial,
    sans-serif;
}

#app {
  position: fixed;
  inset: 0;
}

#battlefield {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  cursor: crosshair;
}

#ui {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.panel {
  pointer-events: auto;
  position: absolute;
  top: 16px;
  right: 16px;
  width: min(320px, calc(100vw - 32px));
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: 12px;
  padding: 14px;
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.25);
}

.title {
  font-size: 13px;
  letter-spacing: 0.18em;
  color: var(--muted);
  margin-bottom: 10px;
  font-weight: 700;
}

.row {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
  flex-wrap: wrap;
}

.label {
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 6px;
}

button,
.seg {
  background: rgba(255, 255, 255, 0.04);
  color: var(--text);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  cursor: pointer;
}

button:hover {
  background: rgba(255, 255, 255, 0.08);
}

button.active {
  border-color: rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.12);
}

button.red.active {
  border-color: rgba(255, 95, 109, 0.8);
  color: #fff;
  background: rgba(255, 95, 109, 0.16);
}

button.blue.active {
  border-color: rgba(93, 169, 255, 0.8);
  color: #fff;
  background: rgba(93, 169, 255, 0.16);
}

button.primary {
  background: rgba(255, 255, 255, 0.12);
  font-weight: 600;
}

button.danger {
  color: #ffb3b3;
}

.stat {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}

.stat strong {
  color: var(--text);
  font-weight: 600;
}

.help {
  margin-top: 10px;
  font-size: 11px;
  color: #8894a5;
  line-height: 1.45;
}

.banner {
  pointer-events: none;
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(20, 24, 33, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 12px;
  color: var(--muted);
  backdrop-filter: blur(8px);
  text-align: center;
  white-space: nowrap;
}

.inspector {
  pointer-events: auto;
  position: absolute;
  top: 16px;
  left: 16px;
  width: min(320px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow: auto;
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: 12px;
  padding: 14px;
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.25);
  display: none;
}

.insp-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 10px;
}

.insp-close {
  padding: 2px 8px;
  line-height: 1;
  font-size: 18px;
  border-radius: 8px;
}

.insp-section {
  padding: 10px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
}

.insp-row,
.insp-kv {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 6px;
}

.insp-kv strong,
.insp-row span:last-child {
  color: var(--text);
  font-weight: 500;
  text-align: right;
}

.bar {
  height: 8px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 999px;
  overflow: hidden;
  margin-bottom: 10px;
}

.bar:last-child {
  margin-bottom: 0;
}

.bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.08s linear;
}

.bar-fill.hp {
  background: linear-gradient(90deg, #ff5f6d, #ff8a7a);
}

.bar-fill.sta {
  background: linear-gradient(90deg, #7cc4ff, #5da9ff);
}

.toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 6px;
  cursor: pointer;
}

.toggle input {
  accent-color: #8fb7ff;
}

.toggle:last-child {
  margin-bottom: 0;
}

.tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.tabs button {
  flex: 1;
}
--- tests/e2e/gameplay.spec.ts (Prettier output) ---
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
      await expect(page.locator('#banner')).toContainText('Battle running');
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
  });
});
