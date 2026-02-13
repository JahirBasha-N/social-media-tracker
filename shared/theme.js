/**
 * Dark mode / theme management.
 * Reads user preference from storage, applies data-theme attribute.
 * Supports "system", "light", "dark".
 */
const Theme = (() => {
  let _mediaQuery = null;
  let _currentMode = 'system';

  function init() {
    chrome.storage.local.get('settings', (result) => {
      const settings = result?.settings;
      _currentMode = settings?.darkMode || 'system';
      apply(_currentMode);
    });

    // Listen for storage changes (e.g., user changes theme in options)
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.settings?.newValue?.darkMode !== undefined) {
        _currentMode = changes.settings.newValue.darkMode;
        apply(_currentMode);
      }
    });
  }

  function apply(mode) {
    _currentMode = mode;
    // Clean up previous listener
    if (_mediaQuery) {
      _mediaQuery.removeEventListener('change', _onSystemChange);
    }

    if (mode === 'system') {
      _mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      _mediaQuery.addEventListener('change', _onSystemChange);
      _setTheme(_mediaQuery.matches ? 'dark' : 'light');
    } else {
      _setTheme(mode);
    }
  }

  function _onSystemChange(e) {
    if (_currentMode === 'system') {
      _setTheme(e.matches ? 'dark' : 'light');
    }
  }

  function _setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
  }

  function getEffective() {
    return document.documentElement.getAttribute('data-theme') || 'light';
  }

  return { init, apply, getEffective };
})();
