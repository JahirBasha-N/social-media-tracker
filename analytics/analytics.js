document.addEventListener('DOMContentLoaded', async () => {
  Theme.init();

  const periodBtns = document.querySelectorAll('.smt-period-btn');
  const totalTimeEl = document.getElementById('totalTime');
  const dailyAvgEl = document.getElementById('dailyAvg');
  const peakDayEl = document.getElementById('peakDay');
  const mostUsedEl = document.getElementById('mostUsed');
  const productivityScoreEl = document.getElementById('productivityScore');
  const trendCanvas = document.getElementById('trendChart');
  const platformCanvas = document.getElementById('platformChart');
  const platformDetails = document.getElementById('platformDetails');

  let currentDays = 7;

  // Period selector
  periodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      periodBtns.forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      currentDays = parseInt(btn.dataset.days, 10);
      loadAnalytics(currentDays);
    });
  });

  await loadAnalytics(currentDays);

  // Re-render on resize
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderCharts(window._lastAnalyticsData), 200);
  });

  async function loadAnalytics(days) {
    try {
      // Get history + today's data
      const historyResult = await chrome.runtime.sendMessage({ type: MESSAGES.GET_HISTORY, days });
      const todayResult = await chrome.runtime.sendMessage({ type: MESSAGES.FLUSH_AND_GET });

      const history = historyResult?.history || [];
      const today = todayResult?.usage;
      const settings = todayResult?.settings || DEFAULT_SETTINGS;

      // Build combined data including today
      const allDays = [...history];
      if (today && today.date) {
        const todayEntry = {
          date: today.date,
          platforms: {},
          totalAllPlatforms: 0,
        };
        for (const [id, p] of Object.entries(today.platforms || {})) {
          if (p?.totalSeconds > 0) {
            todayEntry.platforms[id] = { totalSeconds: p.totalSeconds };
            todayEntry.totalAllPlatforms += p.totalSeconds;
          }
        }
        // Replace or add today
        const todayIdx = allDays.findIndex((d) => d.date === today.date);
        if (todayIdx >= 0) {
          allDays[todayIdx] = todayEntry;
        } else {
          allDays.push(todayEntry);
        }
      }

      allDays.sort((a, b) => a.date.localeCompare(b.date));

      const analyticsData = { allDays, settings, days };
      window._lastAnalyticsData = analyticsData;

      renderStats(analyticsData);
      renderCharts(analyticsData);
      renderDetails(analyticsData);

      A11y.announce(`Analytics loaded for ${days} days`);
    } catch (err) {
      console.error('[SMT Analytics] Failed to load data:', err);
    }
  }

  function renderStats({ allDays, settings }) {
    if (allDays.length === 0) {
      totalTimeEl.textContent = '0s';
      dailyAvgEl.textContent = '0s';
      peakDayEl.textContent = '--';
      mostUsedEl.textContent = '--';
      productivityScoreEl.textContent = '--';
      return;
    }

    // Total time
    const totalSeconds = allDays.reduce((sum, d) => sum + (d.totalAllPlatforms || 0), 0);
    totalTimeEl.textContent = formatTime(totalSeconds);

    // Daily average
    const avgSeconds = totalSeconds / allDays.length;
    dailyAvgEl.textContent = formatTime(avgSeconds);

    // Peak day
    let peakTotal = 0;
    let peakDate = '--';
    for (const d of allDays) {
      const dayTotal = d.totalAllPlatforms || 0;
      if (dayTotal > peakTotal) {
        peakTotal = dayTotal;
        peakDate = d.date;
      }
    }
    // Format date as Mon DD
    if (peakDate !== '--') {
      const pd = new Date(peakDate + 'T00:00:00');
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      peakDayEl.textContent = `${months[pd.getMonth()]} ${pd.getDate()}`;
    } else {
      peakDayEl.textContent = '--';
    }

    // Most used platform
    const platformTotals = {};
    for (const d of allDays) {
      for (const [pid, p] of Object.entries(d.platforms || {})) {
        platformTotals[pid] = (platformTotals[pid] || 0) + (p.totalSeconds || 0);
      }
    }

    let mostUsedPlatform = '--';
    let mostUsedSeconds = 0;
    for (const [pid, secs] of Object.entries(platformTotals)) {
      if (secs > mostUsedSeconds) {
        mostUsedSeconds = secs;
        mostUsedPlatform = PLATFORMS[pid]?.name || pid;
      }
    }
    mostUsedEl.textContent = mostUsedPlatform;

    // Productivity score: 100 minus penalty for exceeding limits per day
    let totalScore = 0;
    for (const d of allDays) {
      let dayScore = 100;
      for (const [pid, p] of Object.entries(d.platforms || {})) {
        const limit = settings.platforms?.[pid]?.limitSeconds || 3600;
        if (p.totalSeconds > limit) {
          const overPct = ((p.totalSeconds - limit) / limit) * 100;
          dayScore -= Math.min(overPct * 0.5, 20); // cap per-platform penalty
        }
      }
      totalScore += Math.max(dayScore, 0);
    }
    const avgScore = Math.round(totalScore / allDays.length);
    productivityScoreEl.textContent = avgScore;
  }

  function renderCharts(analyticsData) {
    if (!analyticsData) return;
    const { allDays } = analyticsData;

    // Trend chart - daily totals
    const trendLabels = allDays.map((d) => {
      const dt = new Date(d.date + 'T00:00:00');
      return `${dt.getMonth() + 1}/${dt.getDate()}`;
    });
    const trendValues = allDays.map((d) => (d.totalAllPlatforms || 0) / 60); // minutes

    ChartRenderer.drawBarChart(trendCanvas, {
      labels: trendLabels,
      datasets: [{ label: 'Minutes', data: trendValues, color: '#6366f1' }],
    }, {
      formatValue: (v) => Math.round(v) + 'm',
    });

    // Platform breakdown
    const platformTotals = {};
    for (const d of allDays) {
      for (const [pid, p] of Object.entries(d.platforms || {})) {
        platformTotals[pid] = (platformTotals[pid] || 0) + (p.totalSeconds || 0);
      }
    }

    const sorted = Object.entries(platformTotals)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);

    ChartRenderer.drawHorizontalBarChart(platformCanvas, {
      labels: sorted.map(([pid]) => PLATFORMS[pid]?.name || pid),
      values: sorted.map(([, s]) => s / 60),
      colors: sorted.map(([pid]) => PLATFORMS[pid]?.color || '#6366f1'),
    }, {
      formatValue: (v) => formatTime(v * 60),
    });
  }

  function renderDetails({ allDays }) {
    platformDetails.textContent = '';

    const platformTotals = {};
    for (const d of allDays) {
      for (const [pid, p] of Object.entries(d.platforms || {})) {
        platformTotals[pid] = (platformTotals[pid] || 0) + (p.totalSeconds || 0);
      }
    }

    const sorted = Object.entries(platformTotals)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);

    if (sorted.length === 0) {
      const noData = document.createElement('div');
      noData.className = 'smt-no-data';
      noData.textContent = 'No usage data for this period';
      platformDetails.appendChild(noData);
      return;
    }

    const maxSeconds = sorted[0][1];

    for (const [pid, seconds] of sorted) {
      const platform = PLATFORMS[pid];
      if (!platform) continue;

      const row = document.createElement('div');
      row.className = 'smt-details-row';
      row.setAttribute('role', 'row');

      const dot = document.createElement('span');
      dot.className = 'smt-details-dot';
      dot.style.background = platform.color;
      dot.setAttribute('aria-hidden', 'true');

      const name = document.createElement('span');
      name.className = 'smt-details-name';
      name.textContent = platform.name;

      const time = document.createElement('span');
      time.className = 'smt-details-time';
      time.textContent = formatTime(seconds);

      const barTrack = document.createElement('div');
      barTrack.className = 'smt-details-bar-track';

      const bar = document.createElement('div');
      bar.className = 'smt-details-bar';
      bar.style.width = ((seconds / maxSeconds) * 100) + '%';
      bar.style.background = platform.color;

      A11y.setupProgressBar(barTrack, seconds, maxSeconds,
        `${platform.name}: ${formatTime(seconds)}`
      );

      barTrack.appendChild(bar);

      row.appendChild(dot);
      row.appendChild(name);
      row.appendChild(time);
      row.appendChild(barTrack);

      platformDetails.appendChild(row);
    }
  }
});
