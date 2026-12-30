/**
 * Tab switching for UI (Controls / Battles).
 *
 * @module ui/tabs
 */

/**
 * Initialize tab switching.
 *
 * @param {HTMLElement} root - Root DOM element
 * @param {Object} callbacks - Callback functions
 * @param {Function} callbacks.onLoadPreset - Called when preset button clicked
 * @param {Function} callbacks.onBenchLog - Called when benchmark log clicked
 */
export function initTabs(root, callbacks) {
  const tabs = root.querySelector('#tabs');
  const tabControls = root.querySelector('#tab-controls');
  const tabBattles = root.querySelector('#tab-battles');

  tabs.addEventListener('click', e => {
    const btn = e.target.closest('button[data-tab]');
    if (!btn) {
      return;
    }
    const tab = btn.dataset.tab;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    tabControls.style.display = tab === 'controls' ? 'block' : 'none';
    tabBattles.style.display = tab === 'battles' ? 'block' : 'none';
  });

  tabBattles.addEventListener('click', e => {
    const btn = e.target.closest('button[data-preset]');
    if (!btn) {
      return;
    }
    callbacks.onLoadPreset?.(btn.dataset.preset);
  });

  const benchLogBtn = root.querySelector('#bench-log-btn');
  benchLogBtn.addEventListener('click', () => callbacks.onBenchLog?.());
}
