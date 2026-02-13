document.addEventListener('DOMContentLoaded', async () => {
  Theme.init();

  const globalToggle = document.getElementById('globalToggle');
  const statusText = document.getElementById('statusText');
  const trackingStatus = document.getElementById('trackingStatus');
  const platformList = document.getElementById('platformList');
  const optionsBtn = document.getElementById('optionsBtn');
  const analyticsBtn = document.getElementById('analyticsBtn');

  let refreshInterval = null;

  await refreshData();

  refreshInterval = setInterval(refreshData, 5000);

  // Clean up interval on unload
  window.addEventListener('unload', () => {
    if (refreshInterval) clearInterval(refreshInterval);
  });

  globalToggle.addEventListener('change', async () => {
    const response = await chrome.runtime.sendMessage({ type: MESSAGES.TOGGLE_TRACKING });
    if (response) {
      updateStatusUI(response.globalEnabled);
      A11y.announce(response.globalEnabled ? 'Tracking enabled' : 'Tracking paused');
    }
  });

  optionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  analyticsBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('analytics/analytics.html') });
  });

  async function refreshData() {
    try {
      const response = await chrome.runtime.sendMessage({ type: MESSAGES.FLUSH_AND_GET });
      if (response && response.usage && response.settings) {
        renderPlatforms(response.usage, response.settings, response.tracking);
        updateStatusUI(response.settings.globalEnabled);
        globalToggle.checked = response.settings.globalEnabled;
      }
    } catch {
      platformList.textContent = '';
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'smt-empty';
      emptyDiv.textContent = 'Unable to load data';
      platformList.appendChild(emptyDiv);
    }
  }

  function updateStatusUI(enabled) {
    if (enabled) {
      statusText.textContent = 'Tracking active';
      trackingStatus.classList.remove('paused');
    } else {
      statusText.textContent = 'Tracking paused';
      trackingStatus.classList.add('paused');
    }
  }

  function renderPlatforms(usage, settings, tracking) {
    const entries = Object.entries(PLATFORMS)
      .map(([id, platform]) => {
        const platformUsage = (usage.platforms && usage.platforms[id]) || { totalSeconds: 0 };
        const platformSettings = (settings.platforms && settings.platforms[id]) || { limitSeconds: 3600, enabled: true };
        return {
          id,
          platform,
          totalSeconds: platformUsage.totalSeconds,
          limitSeconds: platformSettings.limitSeconds,
          enabled: platformSettings.enabled,
          isTracking: tracking?.activePlatform === id,
        };
      })
      .filter((e) => e.enabled)
      .sort((a, b) => b.totalSeconds - a.totalSeconds);

    platformList.textContent = '';

    if (entries.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'smt-empty';
      emptyDiv.textContent = 'No platforms enabled';
      platformList.appendChild(emptyDiv);
      return;
    }

    for (const entry of entries) {
      const pct = getPercentage(entry.totalSeconds, entry.limitSeconds);
      const color = getProgressColor(pct);

      const card = document.createElement('div');
      card.className = 'smt-platform-card' + (entry.isTracking ? ' tracking' : '');
      card.setAttribute('role', 'listitem');

      const top = document.createElement('div');
      top.className = 'smt-platform-top';

      const nameDiv = document.createElement('div');
      nameDiv.className = 'smt-platform-name';

      const dot = document.createElement('span');
      dot.className = 'smt-platform-dot';
      dot.style.background = entry.platform.color;
      dot.setAttribute('aria-hidden', 'true');

      const nameText = document.createTextNode(entry.platform.name);

      nameDiv.appendChild(dot);
      nameDiv.appendChild(nameText);

      const timeDiv = document.createElement('div');
      timeDiv.className = 'smt-platform-time';

      const currentSpan = document.createElement('span');
      currentSpan.className = 'smt-current';
      currentSpan.textContent = formatTime(entry.totalSeconds);

      const limitText = document.createTextNode(' / ' + formatTime(entry.limitSeconds));

      timeDiv.appendChild(currentSpan);
      timeDiv.appendChild(limitText);

      top.appendChild(nameDiv);
      top.appendChild(timeDiv);

      const track = document.createElement('div');
      track.className = 'smt-progress-track';

      const bar = document.createElement('div');
      bar.className = 'smt-progress-bar';
      bar.style.width = Math.min(pct, 100) + '%';
      bar.style.background = color;

      A11y.setupProgressBar(track, entry.totalSeconds, entry.limitSeconds,
        `${entry.platform.name}: ${formatTime(entry.totalSeconds)} of ${formatTime(entry.limitSeconds)} used`
      );

      track.appendChild(bar);

      card.appendChild(top);
      card.appendChild(track);
      platformList.appendChild(card);
    }
  }
});
