/**
 * Accessibility utilities — ARIA helpers, screen reader support, focus management.
 */
const A11y = (() => {
  let _liveRegion = null;

  /**
   * Make a non-button element keyboard-activatable.
   * Adds role="button", tabindex="0", and Enter/Space key handler.
   */
  function makeActivatable(el, handler) {
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.addEventListener('click', handler);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handler(e);
      }
    });
  }

  /**
   * Announce a message to screen readers via aria-live region.
   * @param {string} message - text to announce
   * @param {'polite'|'assertive'} priority
   */
  function announce(message, priority = 'polite') {
    if (!_liveRegion) {
      _liveRegion = document.createElement('div');
      _liveRegion.className = 'smt-sr-only';
      _liveRegion.setAttribute('aria-live', priority);
      _liveRegion.setAttribute('aria-atomic', 'true');
      document.body.appendChild(_liveRegion);
    }
    _liveRegion.setAttribute('aria-live', priority);
    // Clear then set to trigger re-announcement
    _liveRegion.textContent = '';
    requestAnimationFrame(() => {
      _liveRegion.textContent = message;
    });
  }

  /**
   * Set up a progress bar element with proper ARIA attributes.
   */
  function setupProgressBar(el, current, max, label) {
    el.setAttribute('role', 'progressbar');
    el.setAttribute('aria-valuenow', Math.round(current));
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', Math.round(max));
    if (label) {
      el.setAttribute('aria-label', label);
    }
  }

  return { makeActivatable, announce, setupProgressBar };
})();
