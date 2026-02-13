/**
 * Focus Mode — Full-page block screen when time limit is exceeded
 * and focus mode is enabled with action "block".
 */
(function () {
  'use strict';

  let focusOverlay = null;
  let recheckTimer = null;

  // Listen for block messages from service worker (sent on every tick while over limit)
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === MESSAGES.ACTIVATE_FOCUS_MODE) {
      // Only show if not already showing (avoid flicker from repeated tick messages)
      if (!focusOverlay) {
        showFocusBlock(message.platform, message.currentSeconds, message.limitSeconds);
      }
      sendResponse({ received: true });
    }
    return false;
  });

  // Check focus mode state on page load
  checkFocusMode();

  async function checkFocusMode() {
    try {
      // FIX: Send the caller's platform so the service worker checks the right one
      const platform = identifyPlatform(window.location.href);
      if (!platform) return;

      const response = await chrome.runtime.sendMessage({
        type: MESSAGES.CHECK_FOCUS_MODE,
        platform,
      });
      if (response?.active && response?.shouldBlock) {
        showFocusBlock(response.platform, response.currentSeconds, response.limitSeconds);
      }
    } catch {
      // Service worker not ready
    }
  }

  function showFocusBlock(platformId, currentSeconds, limitSeconds) {
    removeFocusBlock();

    const platformName = (typeof PLATFORMS !== 'undefined' && PLATFORMS[platformId]?.name) || platformId;

    focusOverlay = document.createElement('div');
    focusOverlay.id = 'smt-focus-overlay';
    focusOverlay.className = 'smt-focus-overlay';
    focusOverlay.setAttribute('role', 'alertdialog');
    focusOverlay.setAttribute('aria-modal', 'true');
    focusOverlay.setAttribute('aria-label', 'Focus Mode - Time limit exceeded');

    const container = document.createElement('div');
    container.className = 'smt-focus-container';

    const icon = document.createElement('div');
    icon.className = 'smt-focus-icon';
    icon.textContent = '\u26d4';

    const title = document.createElement('h1');
    title.className = 'smt-focus-title';
    title.textContent = 'Focus Mode Active';

    const msg = document.createElement('p');
    msg.className = 'smt-focus-message';
    msg.textContent = `You've exceeded your ${formatTime(limitSeconds)} limit on ${platformName}. Time spent: ${formatTime(currentSeconds)}.`;

    const sub = document.createElement('p');
    sub.className = 'smt-focus-submessage';
    sub.textContent = 'Take a break and come back later!';

    const graceBtn = document.createElement('button');
    graceBtn.className = 'smt-focus-grace-btn';
    graceBtn.textContent = `Continue anyway (${FOCUS_GRACE_MINUTES} min grace)`;
    graceBtn.setAttribute('aria-label', `Continue browsing for ${FOCUS_GRACE_MINUTES} more minutes`);
    graceBtn.addEventListener('click', async () => {
      try {
        await chrome.runtime.sendMessage({
          type: MESSAGES.FOCUS_MODE_GRACE,
          platform: platformId,
        });
      } catch {
        // ignore
      }
      removeFocusBlock();

      // FIX: Schedule a re-check after the grace period expires
      clearTimeout(recheckTimer);
      recheckTimer = setTimeout(() => {
        checkFocusMode();
      }, FOCUS_GRACE_MINUTES * 60 * 1000 + 2000); // grace + 2s buffer
    });

    container.appendChild(icon);
    container.appendChild(title);
    container.appendChild(msg);
    container.appendChild(sub);
    container.appendChild(graceBtn);
    focusOverlay.appendChild(container);
    document.body.appendChild(focusOverlay);

    graceBtn.focus();
  }

  function removeFocusBlock() {
    if (focusOverlay) {
      focusOverlay.remove();
      focusOverlay = null;
    }
    const orphan = document.getElementById('smt-focus-overlay');
    if (orphan) orphan.remove();
  }

  // FIX: Re-check focus mode on SPA navigations (like content.js does)
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      // Re-check whether this page should be blocked
      checkFocusMode();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
