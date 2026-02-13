/* Social Media Tracker - Content Script */
/* Injected into tracked social media pages */

(function () {
  'use strict';

  let currentBanner = null;
  let autoFadeTimer = null;
  let dismissedExceeded = false;

  // Listen for overlay messages from the service worker
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === MESSAGES.SHOW_OVERLAY) {
      showBanner(message.level, message.platform, message.currentSeconds, message.limitSeconds);
      sendResponse({ received: true });
    }
    return false;
  });

  // On page load, self-check if limits are already exceeded
  checkOnLoad();

  async function checkOnLoad() {
    try {
      const response = await chrome.runtime.sendMessage({ type: MESSAGES.FLUSH_AND_GET });
      if (!response || !response.usage || !response.settings) return;

      const { usage, settings } = response;
      const platform = identifyPlatform(window.location.href);
      if (!platform) return;

      const platformUsage = (usage.platforms && usage.platforms[platform]) || null;
      const platformSettings = (settings.platforms && settings.platforms[platform]) || null;
      if (!platformUsage || !platformSettings || !platformSettings.enabled) return;
      if (!settings.overlayEnabled) return;

      const pct = getPercentage(platformUsage.totalSeconds, platformSettings.limitSeconds);

      // FIX: If focus mode is active with "block" action and limit exceeded,
      // skip the banner — focus-mode.js handles it with a full-page block instead
      if (pct >= 100 && settings.focusModeEnabled && settings.focusModeAction === 'block') {
        return;
      }

      if (pct >= 100) {
        showBanner('exceeded', platform, platformUsage.totalSeconds, platformSettings.limitSeconds);
      } else if (pct >= 80) {
        showBanner('warning', platform, platformUsage.totalSeconds, platformSettings.limitSeconds);
      }
    } catch {
      // Service worker may not be ready
    }
  }

  function showBanner(level, platformId, currentSeconds, limitSeconds) {
    // FIX: If focus mode overlay is present, don't also show the banner
    if (document.getElementById('smt-focus-overlay')) return;

    removeBanner();
    dismissedExceeded = false;

    const platformName = (typeof PLATFORMS !== 'undefined' && PLATFORMS[platformId]?.name) || platformId;
    const isExceeded = level === 'exceeded';

    const banner = document.createElement('div');
    banner.className = `smt-overlay-banner smt-${level}`;
    banner.id = 'smt-overlay-banner';
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');

    const content = document.createElement('div');
    content.className = 'smt-banner-content';

    const iconSpan = document.createElement('span');
    iconSpan.className = 'smt-banner-icon';
    iconSpan.textContent = isExceeded ? '\u26d4' : '\u26a0\ufe0f';

    const textDiv = document.createElement('div');
    textDiv.className = 'smt-banner-text';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'smt-banner-title';
    titleSpan.textContent = isExceeded ? 'Time Limit Exceeded!' : 'Time Limit Warning';

    const detailSpan = document.createElement('span');
    detailSpan.className = 'smt-banner-detail';
    detailSpan.textContent = isExceeded
      ? `You've exceeded your ${formatTime(limitSeconds)} limit on ${platformName}. Time spent: ${formatTime(currentSeconds)}.`
      : `You've used 80% of your ${formatTime(limitSeconds)} limit on ${platformName}. Time spent: ${formatTime(currentSeconds)}.`;

    textDiv.appendChild(titleSpan);
    textDiv.appendChild(detailSpan);

    content.appendChild(iconSpan);
    content.appendChild(textDiv);

    const dismissBtn = document.createElement('button');
    dismissBtn.className = 'smt-banner-dismiss';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.setAttribute('aria-label', 'Dismiss notification');
    dismissBtn.addEventListener('click', () => {
      if (isExceeded) dismissedExceeded = true;
      hideBanner();
    });

    banner.appendChild(content);
    banner.appendChild(dismissBtn);

    document.body.appendChild(banner);
    currentBanner = banner;

    // Auto-fade warning banners after 10s; exceeded banners persist
    if (!isExceeded) {
      clearTimeout(autoFadeTimer);
      autoFadeTimer = setTimeout(hideBanner, 10000);
    }
  }

  function hideBanner() {
    clearTimeout(autoFadeTimer);
    if (currentBanner) {
      currentBanner.classList.add('smt-hiding');
      const ref = currentBanner;
      setTimeout(() => {
        ref.remove();
        if (currentBanner === ref) currentBanner = null;
      }, 300);
    }
  }

  function removeBanner() {
    clearTimeout(autoFadeTimer);
    if (currentBanner) {
      currentBanner.remove();
      currentBanner = null;
    }
    const orphans = document.querySelectorAll('#smt-overlay-banner');
    orphans.forEach((el) => el.remove());
  }

  // Re-check on SPA navigations
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      if (dismissedExceeded || !currentBanner) {
        checkOnLoad();
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
