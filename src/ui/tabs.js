/**
 * Tab switching for UI (Controls / Battles).
 *
 * @module ui/tabs
 */

/**
 * Return a required HTML element from a parent node.
 *
 * @template {HTMLElement} T
 * @param {ParentNode} parent
 * @param {string} selector
 * @returns {T}
 */
function requireElement(parent, selector) {
  const element = parent.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Required UI element not found: ${selector}`);
  }
  return /** @type {T} */ (element);
}

/**
 * Initialize tab switching.
 *
 * @param {HTMLElement} root - Root DOM element
 * @param {Object} callbacks - Callback functions
 * @param {Function} callbacks.onLoadPreset - Called when preset button clicked
 * @param {Function} callbacks.onBenchLog - Called when benchmark log clicked
 */
export function initTabs(root, callbacks) {
  const tabs = requireElement<HTMLDivElement>(root, '#tabs');
  const tabControls = requireElement<HTMLDivElement>(root, '#tab-controls');
  const tabBattles = requireElement<HTMLDivElement>(root, '#tab-battles');

  tabs.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest('button[data-tab]');
    if (!(btn instanceof HTMLButtonElement)) {
      return;
    }
    const tab = btn.dataset.tab;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    tabControls.style.display = tab === 'controls' ? 'block' : 'none';
    tabBattles.style.display = tab === 'battles' ? 'block' : 'none';
  });

  tabBattles.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest('button[data-preset]');
    if (!(btn instanceof HTMLButtonElement)) {
      return;
    }
    callbacks.onLoadPreset?.(btn.dataset.preset);
  });

  const benchLogBtn = requireElement<HTMLButtonElement>(root, '#bench-log-btn');
  benchLogBtn.addEventListener('click', () => callbacks.onBenchLog?.());
}
