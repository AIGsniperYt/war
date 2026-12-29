/**
 * @typedef {Object} TabCallbacks
 * @property {Function} onLoadPreset
 * @property {Function} onBenchLog
 */

/**
 * Initializes tab switching
 * @param {HTMLElement} root
 * @param {TabCallbacks} callbacks
 */
export function initTabs(root, callbacks) {
  const tabs = root.querySelector('#tabs');
  const tabControls = root.querySelector('#tab-controls');
  const tabBattles = root.querySelector('#tab-battles');

  tabs.addEventListener('click', e => {
    const btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    const tab = btn.dataset.tab;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    tabControls.style.display = tab === 'controls' ? 'block' : 'none';
    tabBattles.style.display = tab === 'battles' ? 'block' : 'none';
  });

  tabBattles.addEventListener('click', e => {
    const btn = e.target.closest('button[data-preset]');
    if (!btn) return;
    callbacks.onLoadPreset?.(btn.dataset.preset);
  });

  const benchLogBtn = root.querySelector('#bench-log-btn');
  benchLogBtn.addEventListener('click', () => callbacks.onBenchLog?.());
}
