/**
 * Tab switching for the Controls / Battles views.
 *
 * @module ui/tabs
 */

function requireElement(parent, selector) {
  const element = parent.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Required UI element not found: ${selector}`);
  }
  return element;
}

/**
 * Initialize accessible tab switching.
 *
 * @param {HTMLElement} root
 * @param {Object} callbacks
 * @param {AbortSignal} signal
 */
export function initTabs(root, callbacks, signal) {
  const tabs = requireElement(root, '#tabs');
  const tabControls = requireElement(root, '#tab-controls');
  const tabBattles = requireElement(root, '#tab-battles');
  /** @type {HTMLButtonElement[]} */
  const tabButtons = Array.from(tabs.querySelectorAll('button[data-tab]')).filter(
    button => button instanceof HTMLButtonElement
  );

  function selectTab(tabName) {
    const selectedButton = tabButtons.find(button => button.dataset.tab === tabName);
    if (!selectedButton) {
      return;
    }

    tabButtons.forEach(button => {
      const selected = button === selectedButton;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });

    tabControls.hidden = tabName !== 'controls';
    tabBattles.hidden = tabName !== 'battles';
  }

  tabs.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button[data-tab]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.tab) {
        return;
      }
      selectTab(button.dataset.tab);
    },
    { signal }
  );

  tabs.addEventListener(
    'keydown',
    event => {
      const target = event.target;
      if (!(target instanceof HTMLButtonElement) || !target.dataset.tab) {
        return;
      }

      const currentIndex = tabButtons.indexOf(target);
      if (currentIndex < 0) {
        return;
      }

      let nextIndex = currentIndex;
      switch (event.key) {
        case 'ArrowRight':
          nextIndex = (currentIndex + 1) % tabButtons.length;
          break;
        case 'ArrowLeft':
          nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
          break;
        case 'Home':
          nextIndex = 0;
          break;
        case 'End':
          nextIndex = tabButtons.length - 1;
          break;
        default:
          return;
      }

      event.preventDefault();
      const nextButton = tabButtons[nextIndex];
      const nextTab = nextButton.dataset.tab;
      if (nextTab) {
        selectTab(nextTab);
      }
      nextButton.focus();
    },
    { signal }
  );

  tabBattles.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button[data-preset]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.preset) {
        return;
      }
      callbacks.onLoadPreset?.(button.dataset.preset);
    },
    { signal }
  );

  const benchLogButton = /** @type {HTMLButtonElement} */ (
    requireElement(root, '#bench-log-btn')
  );
  benchLogButton.addEventListener('click', () => callbacks.onBenchLog?.(), { signal });
}
