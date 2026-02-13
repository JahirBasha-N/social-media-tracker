importScripts(
  '/shared/constants.js',
  '/shared/utils.js',
  '/shared/storage-queue.js',
  '/shared/validators.js'
);

// ── Initialization ──

chrome.runtime.onInstalled.addListener(async () => {
  await initializeStorage();
  await ensureAlarms();
  await setupIdleDetection();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarms();
  await setupIdleDetection();
  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.TRACKING]: {
        activePlatform: null,
        activeTabId: null,
        lastTickTimestamp: null,
        idleState: 'active',
        breakReminder: { lastBreakTimestamp: Date.now(), continuousMinutes: 0 },
      },
    });
  } catch (err) {
    console.error('[SMT] Failed to reset tracking on startup:', err);
  }
  await detectAndTrackActiveTab();
});

async function initializeStorage() {
  try {
    const data = await chrome.storage.local.get([
      STORAGE_KEYS.SETTINGS,
      STORAGE_KEYS.USAGE,
      STORAGE_KEYS.TRACKING,
      STORAGE_KEYS.HISTORY_INDEX,
    ]);

    if (!data[STORAGE_KEYS.SETTINGS]) {
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS } });
    } else {
      const merged = { ...DEFAULT_SETTINGS, ...data[STORAGE_KEYS.SETTINGS] };
      merged.platforms = { ...DEFAULT_SETTINGS.platforms, ...data[STORAGE_KEYS.SETTINGS].platforms };
      merged.breakReminders = { ...DEFAULT_SETTINGS.breakReminders, ...(data[STORAGE_KEYS.SETTINGS].breakReminders || {}) };
      merged.schedule = { ...DEFAULT_SETTINGS.schedule, ...(data[STORAGE_KEYS.SETTINGS].schedule || {}) };
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: merged });
    }

    if (!data[STORAGE_KEYS.USAGE] || data[STORAGE_KEYS.USAGE].date !== getTodayString()) {
      if (data[STORAGE_KEYS.USAGE] && data[STORAGE_KEYS.USAGE].date !== getTodayString()) {
        await archiveDayUsage(data[STORAGE_KEYS.USAGE]);
      }
      await chrome.storage.local.set({ [STORAGE_KEYS.USAGE]: createFreshUsage() });
    }

    if (!data[STORAGE_KEYS.TRACKING]) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.TRACKING]: {
          activePlatform: null,
          activeTabId: null,
          lastTickTimestamp: null,
          idleState: 'active',
          breakReminder: { lastBreakTimestamp: Date.now(), continuousMinutes: 0 },
        },
      });
    }

    if (!data[STORAGE_KEYS.HISTORY_INDEX]) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.HISTORY_INDEX]: { dates: [], oldestDate: null },
      });
    }
  } catch (err) {
    console.error('[SMT] initializeStorage failed:', err);
  }
}

async function ensureAlarms() {
  const tickAlarm = await chrome.alarms.get(ALARM_NAMES.TICK);
  if (!tickAlarm) {
    chrome.alarms.create(ALARM_NAMES.TICK, { periodInMinutes: TICK_INTERVAL_MINUTES });
  }

  const resetAlarm = await chrome.alarms.get(ALARM_NAMES.DAILY_RESET);
  if (!resetAlarm) {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    chrome.alarms.create(ALARM_NAMES.DAILY_RESET, {
      when: midnight.getTime(),
      periodInMinutes: 24 * 60,
    });
  }

  const breakAlarm = await chrome.alarms.get(ALARM_NAMES.BREAK_CHECK);
  if (!breakAlarm) {
    chrome.alarms.create(ALARM_NAMES.BREAK_CHECK, { periodInMinutes: BREAK_CHECK_INTERVAL_MINUTES });
  }
}

// ── Idle Detection ──

async function setupIdleDetection() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const settings = data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
    chrome.idle.setDetectionInterval(settings.idleThresholdSeconds || 300);
  } catch (err) {
    console.error('[SMT] setupIdleDetection failed:', err);
  }
}

chrome.idle.onStateChanged.addListener(async (newState) => {
  await StorageQueue.enqueue(async () => {
    try {
      const data = await chrome.storage.local.get(STORAGE_KEYS.TRACKING);
      const tracking = data[STORAGE_KEYS.TRACKING] || {};
      tracking.idleState = newState;

      if (newState === 'idle' || newState === 'locked') {
        await flushElapsedTimeInternal();
        tracking.activePlatform = null;
        tracking.activeTabId = null;
        tracking.lastTickTimestamp = null;
        await chrome.storage.local.set({ [STORAGE_KEYS.TRACKING]: tracking });
        await updateBadge(null);
      } else {
        await chrome.storage.local.set({ [STORAGE_KEYS.TRACKING]: tracking });
        await detectAndTrackActiveTab();
      }
    } catch (err) {
      console.error('[SMT] idle state change failed:', err);
    }
  });
});

// ── Tab / Window Event Handlers ──

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId).catch(() => null);
  if (tab) {
    await handleTabChange(tab.url, activeInfo.tabId);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!changeInfo.url && changeInfo.status !== 'complete') return;
  if (!tab.active) return;

  const focusedWindow = await chrome.windows.getLastFocused().catch(() => null);
  if (!focusedWindow || focusedWindow.id !== tab.windowId) return;

  await handleTabChange(tab.url, tabId);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await StorageQueue.enqueue(async () => {
    try {
      const data = await chrome.storage.local.get(STORAGE_KEYS.TRACKING);
      const tracking = data[STORAGE_KEYS.TRACKING] || {};
      if (tracking.activeTabId === tabId) {
        await flushElapsedTimeInternal();
        await stopTrackingInternal();
      }
    } catch (err) {
      console.error('[SMT] tab remove handling failed:', err);
    }
  });
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await StorageQueue.enqueue(async () => {
      await flushElapsedTimeInternal();
      await stopTrackingInternal();
    });
    return;
  }
  await detectAndTrackActiveTab();
});

async function detectAndTrackActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      await handleTabChange(tab.url, tab.id);
    }
  } catch {
    // No active tab found
  }
}

async function handleTabChange(url, tabId) {
  await StorageQueue.enqueue(async () => {
    try {
      const data = await chrome.storage.local.get([STORAGE_KEYS.SETTINGS, STORAGE_KEYS.TRACKING]);
      const settings = await getEffectiveSettings(data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS);
      const tracking = data[STORAGE_KEYS.TRACKING] || {};

      if (tracking.idleState === 'idle' || tracking.idleState === 'locked') return;

      if (!settings.globalEnabled) {
        await flushElapsedTimeInternal();
        await stopTrackingInternal();
        return;
      }

      const platform = identifyPlatform(url);

      if (tracking.activePlatform && (tracking.activePlatform !== platform || tracking.activeTabId !== tabId)) {
        await flushElapsedTimeInternal();
      }

      if (platform && settings.platforms[platform]?.enabled) {
        await startTrackingInternal(platform, tabId);
      } else {
        await stopTrackingInternal();
      }
    } catch (err) {
      console.error('[SMT] handleTabChange failed:', err);
    }
  });
}

async function startTrackingInternal(platform, tabId) {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.TRACKING);
    const existing = data[STORAGE_KEYS.TRACKING] || {};
    await chrome.storage.local.set({
      [STORAGE_KEYS.TRACKING]: {
        ...existing,
        activePlatform: platform,
        activeTabId: tabId,
        lastTickTimestamp: Date.now(),
      },
    });
    await updateBadge(platform);
  } catch (err) {
    console.error('[SMT] startTracking failed:', err);
  }
}

async function stopTrackingInternal() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.TRACKING);
    const existing = data[STORAGE_KEYS.TRACKING] || {};

    // FIX: Reset break reminder BEFORE the write so it actually persists
    const breakReminder = existing.breakReminder
      ? { lastBreakTimestamp: Date.now(), continuousMinutes: 0 }
      : { lastBreakTimestamp: Date.now(), continuousMinutes: 0 };

    await chrome.storage.local.set({
      [STORAGE_KEYS.TRACKING]: {
        ...existing,
        activePlatform: null,
        activeTabId: null,
        lastTickTimestamp: null,
        breakReminder,
      },
    });
    await updateBadge(null);
  } catch (err) {
    console.error('[SMT] stopTracking failed:', err);
  }
}

// ── Time Accumulation ──

async function flushElapsedTime() {
  await StorageQueue.enqueue(flushElapsedTimeInternal);
}

async function flushElapsedTimeInternal() {
  try {
    const data = await chrome.storage.local.get([
      STORAGE_KEYS.TRACKING,
      STORAGE_KEYS.USAGE,
      STORAGE_KEYS.SETTINGS,
    ]);
    const tracking = data[STORAGE_KEYS.TRACKING] || {};
    let usage = data[STORAGE_KEYS.USAGE];
    const settings = await getEffectiveSettings(data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS);

    if (!tracking.activePlatform || !tracking.lastTickTimestamp) return;

    // Day rollover check
    const today = getTodayString();
    if (!usage || usage.date !== today) {
      if (usage && usage.date !== today) {
        await archiveDayUsage(usage);
      }
      usage = createFreshUsage();
    }

    const elapsed = Date.now() - tracking.lastTickTimestamp;

    if (elapsed > STALE_THRESHOLD_MS) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.TRACKING]: { ...tracking, lastTickTimestamp: Date.now() },
        [STORAGE_KEYS.USAGE]: usage,
      });
      return;
    }

    const elapsedSeconds = elapsed / 1000;
    const platform = tracking.activePlatform;

    if (!usage.platforms[platform]) {
      usage.platforms[platform] = { totalSeconds: 0, warned80: false, warned100: false };
    }

    usage.platforms[platform].totalSeconds += elapsedSeconds;

    // Update break reminder continuous time
    if (tracking.breakReminder) {
      tracking.breakReminder.continuousMinutes += elapsedSeconds / 60;
    }

    await chrome.storage.local.set({
      [STORAGE_KEYS.TRACKING]: { ...tracking, lastTickTimestamp: Date.now() },
      [STORAGE_KEYS.USAGE]: usage,
    });

    await checkThresholds(platform, usage, settings);
    await updateBadge(platform);
  } catch (err) {
    console.error('[SMT] flushElapsedTime failed:', err);
  }
}

// ── Badge ──

async function updateBadge(platform) {
  try {
    const data = await chrome.storage.local.get([STORAGE_KEYS.USAGE, STORAGE_KEYS.SETTINGS]);
    const settings = data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;

    if (!settings.badgeEnabled || !platform) {
      await chrome.action.setBadgeText({ text: '' });
      return;
    }

    const usage = data[STORAGE_KEYS.USAGE];
    if (!usage?.platforms?.[platform]) {
      await chrome.action.setBadgeText({ text: '' });
      return;
    }

    const seconds = usage.platforms[platform].totalSeconds;
    const limit = settings.platforms[platform]?.limitSeconds || 3600;
    const pct = getPercentage(seconds, limit);
    const color = getBadgeColor(pct);

    await chrome.action.setBadgeText({ text: formatBadgeTime(seconds) });
    await chrome.action.setBadgeBackgroundColor({ color });
  } catch (err) {
    console.error('[SMT] updateBadge failed:', err);
  }
}

// ── Threshold Checks ──

async function checkThresholds(platformId, usage, settings) {
  const platformSettings = settings.platforms[platformId];
  if (!platformSettings || !platformSettings.enabled) return;

  const platformUsage = usage.platforms[platformId];
  if (!platformUsage) return;

  const limit = getEffectiveLimit(platformId, settings);
  const current = platformUsage.totalSeconds;
  const percentage = getPercentage(current, limit);
  const platformName = PLATFORMS[platformId]?.name || platformId;

  // 100% threshold — notification + overlay fire once, but focus mode re-checks every tick
  if (percentage >= 100) {
    // Fire notification/overlay only on the first crossing
    if (!platformUsage.warned100) {
      platformUsage.warned100 = true;
      try {
        await chrome.storage.local.set({ [STORAGE_KEYS.USAGE]: usage });
      } catch (err) {
        console.error('[SMT] Failed to save warned100 flag:', err);
      }

      if (settings.notificationsEnabled) {
        chrome.notifications.create(`smt-exceeded-${platformId}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: 'Time Limit Exceeded!',
          message: `You've exceeded your ${formatTime(limit)} limit on ${platformName}. Time spent: ${formatTime(current)}.`,
          priority: 2,
        });
      }

      if (settings.overlayEnabled) {
        await sendOverlayMessage(platformId, 'exceeded', current, limit);
      }
    }

    // FIX: Focus mode re-checks on EVERY tick while over limit (not just once)
    if (settings.focusModeEnabled && settings.focusModeAction === 'block') {
      await enforceFocusMode(platformId, current, limit);
    }
  }
  // 80% threshold
  else if (percentage >= 80 && !platformUsage.warned80) {
    platformUsage.warned80 = true;
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.USAGE]: usage });
    } catch (err) {
      console.error('[SMT] Failed to save warned80 flag:', err);
    }

    if (settings.notificationsEnabled) {
      chrome.notifications.create(`smt-warning-${platformId}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: 'Time Limit Warning',
        message: `You've used 80% of your ${formatTime(limit)} limit on ${platformName}. Time spent: ${formatTime(current)}.`,
        priority: 1,
      });
    }

    if (settings.overlayEnabled) {
      await sendOverlayMessage(platformId, 'warning', current, limit);
    }
  }
}

function getEffectiveLimit(platformId, settings) {
  const baseLimit = settings.platforms[platformId]?.limitSeconds || 3600;

  if (settings.schedule?.enabled) {
    const workHoursActive = isWorkHours(settings);
    if (workHoursActive === true && settings.schedule.workLimits?.[platformId]) {
      return settings.schedule.workLimits[platformId];
    }
    if (workHoursActive === false && settings.schedule.personalLimits?.[platformId]) {
      return settings.schedule.personalLimits[platformId];
    }
  }

  return baseLimit;
}

async function sendOverlayMessage(platformId, level, currentSeconds, limitSeconds) {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.TRACKING);
    const tracking = data[STORAGE_KEYS.TRACKING] || {};
    if (tracking.activeTabId) {
      await chrome.tabs.sendMessage(tracking.activeTabId, {
        type: MESSAGES.SHOW_OVERLAY,
        platform: platformId,
        level,
        currentSeconds,
        limitSeconds,
      }).catch(() => {});
    }
  } catch {
    // Content script may not be ready
  }
}

// ── Focus Mode ──

/**
 * Enforce focus mode on every tick while the platform is over its limit.
 * Checks grace period, updates blocked platforms list (additive), and
 * sends block message to the active tab.
 */
async function enforceFocusMode(platformId, currentSeconds, limitSeconds) {
  try {
    const fmData = await chrome.storage.local.get(STORAGE_KEYS.FOCUS_MODE);
    const fm = fmData[STORAGE_KEYS.FOCUS_MODE] || {};

    // Respect active grace period
    if (fm.graceUntil && Date.now() < fm.graceUntil) return;

    // FIX: Additive — merge into blockedPlatforms, don't overwrite graceUntil
    const blockedSet = new Set(fm.blockedPlatforms || []);
    blockedSet.add(platformId);

    const updated = {
      active: true,
      blockedPlatforms: [...blockedSet],
      activatedAt: fm.activatedAt || Date.now(),
    };
    // Preserve graceUntil if it exists (even if expired, harmless to keep)
    if (fm.graceUntil) {
      updated.graceUntil = fm.graceUntil;
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.FOCUS_MODE]: updated });

    // Send block message to the active tab on every tick
    const data = await chrome.storage.local.get(STORAGE_KEYS.TRACKING);
    const tracking = data[STORAGE_KEYS.TRACKING] || {};
    if (tracking.activeTabId) {
      await chrome.tabs.sendMessage(tracking.activeTabId, {
        type: MESSAGES.ACTIVATE_FOCUS_MODE,
        platform: platformId,
        currentSeconds,
        limitSeconds,
      }).catch(() => {});
    }
  } catch (err) {
    console.error('[SMT] enforceFocusMode failed:', err);
  }
}

// ── Break Reminders ──

async function checkBreakReminder() {
  try {
    const data = await chrome.storage.local.get([STORAGE_KEYS.TRACKING, STORAGE_KEYS.SETTINGS]);
    const settings = data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
    const tracking = data[STORAGE_KEYS.TRACKING] || {};

    if (!settings.breakReminders?.enabled) return;
    if (!tracking.activePlatform) return;

    const br = tracking.breakReminder || { continuousMinutes: 0 };
    if (br.continuousMinutes >= settings.breakReminders.intervalMinutes) {
      chrome.notifications.create('smt-break-reminder', {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: 'Time for a Break!',
        message: `You've been on social media for ${Math.round(br.continuousMinutes)} minutes. Take a ${settings.breakReminders.breakDurationMinutes}-minute break!`,
        priority: 2,
      });

      tracking.breakReminder = {
        lastBreakTimestamp: Date.now(),
        continuousMinutes: 0,
      };
      await chrome.storage.local.set({ [STORAGE_KEYS.TRACKING]: tracking });
    }
  } catch (err) {
    console.error('[SMT] checkBreakReminder failed:', err);
  }
}

// ── Historical Data ──

async function archiveDayUsage(usage) {
  if (!usage || !usage.date) return;
  try {
    const key = getHistoryKey(usage.date);
    const totalAllPlatforms = Object.values(usage.platforms || {}).reduce(
      (sum, p) => sum + (p?.totalSeconds || 0), 0
    );

    const historyEntry = {
      date: usage.date,
      platforms: {},
      totalAllPlatforms,
    };

    for (const [id, p] of Object.entries(usage.platforms || {})) {
      if (p?.totalSeconds > 0) {
        historyEntry.platforms[id] = {
          totalSeconds: p.totalSeconds,
          sessions: 1,
        };
      }
    }

    await chrome.storage.local.set({ [key]: historyEntry });

    const indexData = await chrome.storage.local.get(STORAGE_KEYS.HISTORY_INDEX);
    const index = indexData[STORAGE_KEYS.HISTORY_INDEX] || { dates: [], oldestDate: null };

    if (!index.dates.includes(usage.date)) {
      index.dates.push(usage.date);
      index.dates.sort();
    }

    const cutoff = daysAgo(HISTORY_RETENTION_DAYS);
    const toRemove = [];
    index.dates = index.dates.filter((d) => {
      if (d < cutoff) {
        toRemove.push(getHistoryKey(d));
        return false;
      }
      return true;
    });

    index.oldestDate = index.dates[0] || null;
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY_INDEX]: index });

    if (toRemove.length > 0) {
      await chrome.storage.local.remove(toRemove);
    }
  } catch (err) {
    console.error('[SMT] archiveDayUsage failed:', err);
  }
}

async function getHistoryData(days) {
  try {
    const indexData = await chrome.storage.local.get(STORAGE_KEYS.HISTORY_INDEX);
    const index = indexData[STORAGE_KEYS.HISTORY_INDEX] || { dates: [] };

    const cutoff = days ? daysAgo(days) : null;
    const relevantDates = cutoff
      ? index.dates.filter((d) => d >= cutoff)
      : index.dates;

    const keys = relevantDates.map(getHistoryKey);
    if (keys.length === 0) return [];

    const data = await chrome.storage.local.get(keys);
    return relevantDates.map((d) => data[getHistoryKey(d)]).filter(Boolean);
  } catch (err) {
    console.error('[SMT] getHistoryData failed:', err);
    return [];
  }
}

// ── Managed Storage (Enterprise) ──

async function getEffectiveSettings(localSettings) {
  try {
    const managed = await chrome.storage.managed.get(null).catch(() => ({}));
    if (!managed || Object.keys(managed).length === 0) return localSettings;

    const effective = { ...localSettings };

    if (typeof managed.globalEnabled === 'boolean') {
      effective.globalEnabled = managed.globalEnabled;
      effective._managedFields = effective._managedFields || [];
      effective._managedFields.push('globalEnabled');
    }

    if (managed.focusModeForced === true) {
      effective.focusModeEnabled = true;
      effective._managedFields = effective._managedFields || [];
      effective._managedFields.push('focusModeEnabled');
    }

    if (managed.forcedPlatforms?.length > 0) {
      for (const pid of managed.forcedPlatforms) {
        if (effective.platforms[pid]) {
          effective.platforms[pid].enabled = true;
          effective.platforms[pid]._forced = true;
        }
      }
    }

    return effective;
  } catch {
    return localSettings;
  }
}

// ── Alarm Handler ──

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAMES.TICK) {
    await flushElapsedTime();
  } else if (alarm.name === ALARM_NAMES.DAILY_RESET) {
    await StorageQueue.enqueue(async () => {
      try {
        const data = await chrome.storage.local.get(STORAGE_KEYS.USAGE);
        const usage = data[STORAGE_KEYS.USAGE];
        if (usage) {
          await archiveDayUsage(usage);
        }
        await chrome.storage.local.set({ [STORAGE_KEYS.USAGE]: createFreshUsage() });
        // Clear focus mode on daily reset
        await chrome.storage.local.set({
          [STORAGE_KEYS.FOCUS_MODE]: { active: false, blockedPlatforms: [], activatedAt: null },
        });
      } catch (err) {
        console.error('[SMT] daily reset failed:', err);
      }
    });
    await ensureAlarms();
  } else if (alarm.name === ALARM_NAMES.BREAK_CHECK) {
    await checkBreakReminder();
  }
});

// ── Keyboard Shortcuts ──

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-tracking') {
    const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const settings = data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
    settings.globalEnabled = !settings.globalEnabled;
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
    } catch (err) {
      console.error('[SMT] toggle-tracking command failed:', err);
    }

    if (!settings.globalEnabled) {
      await flushElapsedTime();
      await StorageQueue.enqueue(stopTrackingInternal);
    } else {
      await detectAndTrackActiveTab();
    }
  } else if (command === 'open-analytics') {
    chrome.tabs.create({ url: chrome.runtime.getURL('analytics/analytics.html') });
  }
});

// ── Message Handler ──

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((err) => {
    console.error('[SMT] Message handler error:', err);
    sendResponse({ error: err.message });
  });
  return true;
});

async function handleMessage(message, sender) {
  switch (message.type) {
    case MESSAGES.GET_USAGE_DATA: {
      const data = await chrome.storage.local.get([STORAGE_KEYS.USAGE, STORAGE_KEYS.SETTINGS]);
      const settings = await getEffectiveSettings(data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS);
      return {
        usage: data[STORAGE_KEYS.USAGE] || createFreshUsage(),
        settings,
      };
    }

    case MESSAGES.FLUSH_AND_GET: {
      await flushElapsedTime();
      const data = await chrome.storage.local.get([
        STORAGE_KEYS.USAGE,
        STORAGE_KEYS.SETTINGS,
        STORAGE_KEYS.TRACKING,
      ]);
      const settings = await getEffectiveSettings(data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS);
      return {
        usage: data[STORAGE_KEYS.USAGE] || createFreshUsage(),
        settings,
        tracking: data[STORAGE_KEYS.TRACKING] || {},
      };
    }

    case MESSAGES.UPDATE_SETTINGS: {
      const validated = Validators.validateSettingsUpdate(message.settings);
      if (!validated) {
        return { error: 'Invalid settings data' };
      }

      const current = (await chrome.storage.local.get(STORAGE_KEYS.SETTINGS))[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
      const updated = { ...current, ...validated };

      if (validated.platforms) {
        updated.platforms = { ...current.platforms };
        for (const [id, val] of Object.entries(validated.platforms)) {
          updated.platforms[id] = { ...current.platforms[id], ...val };
        }
      }

      if (validated.breakReminders) {
        updated.breakReminders = { ...(current.breakReminders || DEFAULT_SETTINGS.breakReminders), ...validated.breakReminders };
      }

      if (validated.schedule) {
        updated.schedule = { ...(current.schedule || DEFAULT_SETTINGS.schedule), ...validated.schedule };
      }

      if (validated.categories) {
        updated.categories = { ...(current.categories || {}), ...validated.categories };
      }

      try {
        await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: updated });
      } catch (err) {
        console.error('[SMT] Failed to save settings:', err);
        return { error: 'Failed to save settings' };
      }

      if (validated.idleThresholdSeconds) {
        chrome.idle.setDetectionInterval(updated.idleThresholdSeconds);
      }

      if (!updated.globalEnabled) {
        await flushElapsedTime();
        await StorageQueue.enqueue(stopTrackingInternal);
      }

      return { success: true, settings: updated };
    }

    case MESSAGES.TOGGLE_TRACKING: {
      const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
      const settings = data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
      settings.globalEnabled = !settings.globalEnabled;
      try {
        await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
      } catch (err) {
        console.error('[SMT] Failed to toggle tracking:', err);
        return { error: 'Failed to toggle tracking' };
      }

      if (!settings.globalEnabled) {
        await flushElapsedTime();
        await StorageQueue.enqueue(stopTrackingInternal);
      } else {
        await detectAndTrackActiveTab();
      }

      return { success: true, globalEnabled: settings.globalEnabled };
    }

    case MESSAGES.RESET_USAGE: {
      try {
        await chrome.storage.local.set({ [STORAGE_KEYS.USAGE]: createFreshUsage() });
      } catch (err) {
        console.error('[SMT] Failed to reset usage:', err);
        return { error: 'Failed to reset usage' };
      }
      return { success: true };
    }

    case MESSAGES.CHECK_FOCUS_MODE: {
      // FIX: Content script sends its platform so we check the right one
      const callerPlatform = message.platform || null;

      const fmData = await chrome.storage.local.get([
        STORAGE_KEYS.FOCUS_MODE,
        STORAGE_KEYS.SETTINGS,
        STORAGE_KEYS.USAGE,
      ]);
      const fm = fmData[STORAGE_KEYS.FOCUS_MODE] || {};
      const settings = await getEffectiveSettings(fmData[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS);
      const usage = fmData[STORAGE_KEYS.USAGE] || createFreshUsage();

      if (!settings.focusModeEnabled || settings.focusModeAction !== 'block') {
        return { active: false };
      }

      // Check grace period
      if (fm.graceUntil && Date.now() < fm.graceUntil) {
        return { active: false };
      }

      // FIX: Check the caller's own platform, not just blockedPlatforms[0]
      // If caller sent a platform, check if THAT platform is over its limit
      if (callerPlatform) {
        const pUsage = usage.platforms?.[callerPlatform];
        const pSettings = settings.platforms?.[callerPlatform];
        if (!pUsage || !pSettings || !pSettings.enabled) return { active: false };

        const limit = getEffectiveLimit(callerPlatform, settings);
        if (pUsage.totalSeconds >= limit) {
          return {
            active: true,
            shouldBlock: true,
            platform: callerPlatform,
            currentSeconds: pUsage.totalSeconds,
            limitSeconds: limit,
          };
        }
        return { active: false };
      }

      // Fallback: no platform sent — check all blocked platforms
      if (!fm.active || !fm.blockedPlatforms?.length) return { active: false };

      for (const pid of fm.blockedPlatforms) {
        const pUsage = usage.platforms?.[pid];
        const pSettings = settings.platforms?.[pid];
        if (!pUsage || !pSettings) continue;

        const limit = getEffectiveLimit(pid, settings);
        if (pUsage.totalSeconds >= limit) {
          return {
            active: true,
            shouldBlock: true,
            platform: pid,
            currentSeconds: pUsage.totalSeconds,
            limitSeconds: limit,
          };
        }
      }

      return { active: false };
    }

    case MESSAGES.FOCUS_MODE_GRACE: {
      try {
        const fmData = await chrome.storage.local.get(STORAGE_KEYS.FOCUS_MODE);
        const fm = fmData[STORAGE_KEYS.FOCUS_MODE] || {};
        fm.graceUntil = Date.now() + FOCUS_GRACE_MINUTES * 60 * 1000;
        await chrome.storage.local.set({ [STORAGE_KEYS.FOCUS_MODE]: fm });
      } catch (err) {
        console.error('[SMT] Failed to set focus mode grace:', err);
      }
      return { success: true };
    }

    case MESSAGES.GET_HISTORY: {
      const history = await getHistoryData(message.days);
      return { history };
    }

    case MESSAGES.EXPORT_DATA: {
      const history = await getHistoryData(message.days);
      const data = await chrome.storage.local.get(STORAGE_KEYS.USAGE);
      const usage = data[STORAGE_KEYS.USAGE];
      if (usage) {
        const todayEntry = {
          date: usage.date,
          platforms: {},
          totalAllPlatforms: 0,
        };
        for (const [id, p] of Object.entries(usage.platforms || {})) {
          if (p?.totalSeconds > 0) {
            todayEntry.platforms[id] = { totalSeconds: p.totalSeconds, sessions: 1 };
            todayEntry.totalAllPlatforms += p.totalSeconds;
          }
        }
        history.push(todayEntry);
      }
      return { history };
    }

    default:
      return { error: 'Unknown message type' };
  }
}
