/**
 * Input validation for settings updates and other user-provided data.
 * Prevents injection of malformed data structures.
 */
const Validators = (() => {
  const VALID_PLATFORM_IDS = Object.keys(PLATFORMS);
  const MIN_LIMIT_SECONDS = 60;       // 1 minute
  const MAX_LIMIT_SECONDS = 86400;    // 24 hours
  const MIN_IDLE_SECONDS = 30;
  const MAX_IDLE_SECONDS = 1800;      // 30 minutes
  const MIN_BREAK_INTERVAL = 5;
  const MAX_BREAK_INTERVAL = 120;
  const MIN_BREAK_DURATION = 1;
  const MAX_BREAK_DURATION = 30;
  const VALID_DARK_MODES = ['system', 'light', 'dark'];
  const VALID_FOCUS_ACTIONS = ['block', 'warn'];

  function isBoolean(val) {
    return typeof val === 'boolean';
  }

  function isString(val) {
    return typeof val === 'string';
  }

  function isNumber(val) {
    return typeof val === 'number' && !isNaN(val) && isFinite(val);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /**
   * Validate and sanitize a settings update object.
   * Returns a cleaned object with only valid fields, or null if entirely invalid.
   */
  function validateSettingsUpdate(incoming) {
    if (!incoming || typeof incoming !== 'object') return null;

    const cleaned = {};

    // Boolean fields
    const booleanFields = [
      'globalEnabled', 'notificationsEnabled', 'overlayEnabled',
      'badgeEnabled', 'focusModeEnabled'
    ];
    for (const field of booleanFields) {
      if (field in incoming) {
        if (isBoolean(incoming[field])) {
          cleaned[field] = incoming[field];
        }
      }
    }

    // Dark mode
    if ('darkMode' in incoming) {
      if (isString(incoming.darkMode) && VALID_DARK_MODES.includes(incoming.darkMode)) {
        cleaned.darkMode = incoming.darkMode;
      }
    }

    // Focus mode action
    if ('focusModeAction' in incoming) {
      if (isString(incoming.focusModeAction) && VALID_FOCUS_ACTIONS.includes(incoming.focusModeAction)) {
        cleaned.focusModeAction = incoming.focusModeAction;
      }
    }

    // Idle threshold
    if ('idleThresholdSeconds' in incoming) {
      if (isNumber(incoming.idleThresholdSeconds)) {
        cleaned.idleThresholdSeconds = clamp(
          Math.round(incoming.idleThresholdSeconds),
          MIN_IDLE_SECONDS, MAX_IDLE_SECONDS
        );
      }
    }

    // Platform settings
    if ('platforms' in incoming && typeof incoming.platforms === 'object' && incoming.platforms !== null) {
      cleaned.platforms = {};
      for (const [id, val] of Object.entries(incoming.platforms)) {
        if (!VALID_PLATFORM_IDS.includes(id)) continue;
        if (!val || typeof val !== 'object') continue;

        const platformCleaned = {};
        if ('enabled' in val && isBoolean(val.enabled)) {
          platformCleaned.enabled = val.enabled;
        }
        if ('limitSeconds' in val && isNumber(val.limitSeconds)) {
          platformCleaned.limitSeconds = clamp(
            Math.round(val.limitSeconds),
            MIN_LIMIT_SECONDS, MAX_LIMIT_SECONDS
          );
        }
        if (Object.keys(platformCleaned).length > 0) {
          cleaned.platforms[id] = platformCleaned;
        }
      }
      if (Object.keys(cleaned.platforms).length === 0) {
        delete cleaned.platforms;
      }
    }

    // Break reminders
    if ('breakReminders' in incoming && typeof incoming.breakReminders === 'object' && incoming.breakReminders !== null) {
      const br = incoming.breakReminders;
      const brCleaned = {};
      if ('enabled' in br && isBoolean(br.enabled)) {
        brCleaned.enabled = br.enabled;
      }
      if ('intervalMinutes' in br && isNumber(br.intervalMinutes)) {
        brCleaned.intervalMinutes = clamp(Math.round(br.intervalMinutes), MIN_BREAK_INTERVAL, MAX_BREAK_INTERVAL);
      }
      if ('breakDurationMinutes' in br && isNumber(br.breakDurationMinutes)) {
        brCleaned.breakDurationMinutes = clamp(Math.round(br.breakDurationMinutes), MIN_BREAK_DURATION, MAX_BREAK_DURATION);
      }
      if (Object.keys(brCleaned).length > 0) {
        cleaned.breakReminders = brCleaned;
      }
    }

    // Schedule
    if ('schedule' in incoming && typeof incoming.schedule === 'object' && incoming.schedule !== null) {
      const sch = incoming.schedule;
      const schCleaned = {};
      if ('enabled' in sch && isBoolean(sch.enabled)) {
        schCleaned.enabled = sch.enabled;
      }
      if ('workHours' in sch && typeof sch.workHours === 'object' && sch.workHours !== null) {
        const wh = sch.workHours;
        if (isString(wh.start) && isString(wh.end) &&
            /^\d{2}:\d{2}$/.test(wh.start) && /^\d{2}:\d{2}$/.test(wh.end)) {
          schCleaned.workHours = { start: wh.start, end: wh.end };
        }
      }
      if ('workDays' in sch && Array.isArray(sch.workDays)) {
        schCleaned.workDays = sch.workDays.filter(
          (d) => isNumber(d) && d >= 0 && d <= 6
        ).map(Math.round);
      }
      if ('workLimits' in sch && typeof sch.workLimits === 'object' && sch.workLimits !== null) {
        schCleaned.workLimits = validatePlatformLimitsMap(sch.workLimits);
      }
      if ('personalLimits' in sch && typeof sch.personalLimits === 'object' && sch.personalLimits !== null) {
        schCleaned.personalLimits = validatePlatformLimitsMap(sch.personalLimits);
      }
      if (Object.keys(schCleaned).length > 0) {
        cleaned.schedule = schCleaned;
      }
    }

    // Categories
    if ('categories' in incoming && typeof incoming.categories === 'object' && incoming.categories !== null) {
      const catCleaned = {};
      for (const [catId, cat] of Object.entries(incoming.categories)) {
        if (!isString(catId) || catId.length > 50) continue;
        if (!cat || typeof cat !== 'object') continue;
        const c = {};
        if ('name' in cat && isString(cat.name) && cat.name.length <= 50) {
          c.name = cat.name.trim();
        }
        if ('platformIds' in cat && Array.isArray(cat.platformIds)) {
          c.platformIds = cat.platformIds.filter((id) => VALID_PLATFORM_IDS.includes(id));
        }
        if ('limitSeconds' in cat) {
          if (cat.limitSeconds === null) {
            c.limitSeconds = null;
          } else if (isNumber(cat.limitSeconds)) {
            c.limitSeconds = clamp(Math.round(cat.limitSeconds), MIN_LIMIT_SECONDS, MAX_LIMIT_SECONDS);
          }
        }
        if (Object.keys(c).length > 0) {
          catCleaned[catId] = c;
        }
      }
      if (Object.keys(catCleaned).length > 0) {
        cleaned.categories = catCleaned;
      }
    }

    return Object.keys(cleaned).length > 0 ? cleaned : null;
  }

  function validatePlatformLimitsMap(map) {
    const result = {};
    for (const [id, seconds] of Object.entries(map)) {
      if (!VALID_PLATFORM_IDS.includes(id)) continue;
      if (isNumber(seconds)) {
        result[id] = clamp(Math.round(seconds), MIN_LIMIT_SECONDS, MAX_LIMIT_SECONDS);
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }

  return { validateSettingsUpdate, clamp, isBoolean, isNumber, isString, VALID_PLATFORM_IDS };
})();
