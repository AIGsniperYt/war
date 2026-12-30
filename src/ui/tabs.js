/**
 * Tab switching for UI (Controls / Battles).
 *
 * @module ui/tabs
 */

/**
 * Return a required HTML element from a parent node.
 *
 * @param {ParentNode} parent
 * @param {string} selector
 * @returns {HTMLElement}
 */
function requireElement(parent, selector) {
  const element = parent.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Required UI element not found: ${selector}`);
  }
  return element;
}

/**
 * Initialize accessible, keyboard-navigable tabs.
 *
 * @param {HTMLElement} root
 * @param {Object} callbacks
 * @param {Function} callbacks.onLoadPreset
 * @param {Function} callbacks.onBenchLog
 * @param {{signal?: AbortSignal}} options
 */
export function initTabs(root, callbacks, { signal } = {}) {
  const tabs = requireElement(root, '#tabs');
  const tabControls = requireElement(root, '#tab-controls');
  const tabBattles = requireElement(root, '#tab-battles');
  const tabButtons = /** @type {HTMLButtonElement[]} */ (
    Array.from(tabs.querySelectorAll('button[data-tab]'))
  );

  function activateTab(tabName) {
    const selectedButton = tabButtons.find(button => button.dataset.tab === tabName);
    if (!selectedButton) return;

    tabButtons.forEach(button => {
      const selected = button === selectedButton;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });

    tabControls.hidden = tabName !== 'controls';
    tabBattles.hidden = tabName !== 'battles';
  }

  const initialTab = tabButtons.find(button => button.getAttribute('aria-selected') === 'true');
  activateTab(initialTab?.dataset.tab ?? 'controls');

  tabs.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('button[data-tab]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.tab) return;
      activateTab(button.dataset.tab);
    },
    { signal }
  );

  tabs.addEventListener(
    'keydown',
    event => {
      if (!(event.target instanceof HTMLButtonElement) || !event.target.dataset.tab) return;

      const currentIndex = tabButtons.indexOf(event.target);
      let nextIndex;
      if (event.key === 'ArrowRight') {
        nextIndex = (currentIndex + 1) % tabButtons.length;
      } else if (event.key === 'ArrowLeft') {
        nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = tabButtons.length - 1;
      } else {
        return;
      }

      event.preventDefault();
      const nextButton = tabButtons[nextIndex];
      activateTab(nextButton.dataset.tab);
      nextButton.focus();
    },
    { signal }
  );

  tabBattles.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('button[data-preset]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.preset) return;
      callbacks.onLoadPreset?.(button.dataset.preset);
    },
    { signal }
  );

  const benchLogBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#bench-log-btn'));
  benchLogBtn.addEventListener('click', () => callbacks.onBenchLog?.(), { signal });
}
