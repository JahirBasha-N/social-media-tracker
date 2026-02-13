const PLATFORMS = {
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    hostname: 'facebook.com',
    color: '#1877F2',
    defaultLimitMinutes: 60,
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    hostname: 'instagram.com',
    color: '#E4405F',
    defaultLimitMinutes: 60,
  },
  twitter: {
    id: 'twitter',
    name: 'X / Twitter',
    hostname: 'twitter.com',
    altHostnames: ['x.com'],
    color: '#000000',
    defaultLimitMinutes: 60,
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    hostname: 'youtube.com',
    color: '#FF0000',
    defaultLimitMinutes: 90,
  },
  reddit: {
    id: 'reddit',
    name: 'Reddit',
    hostname: 'reddit.com',
    color: '#FF4500',
    defaultLimitMinutes: 60,
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    hostname: 'tiktok.com',
    color: '#010101',
    defaultLimitMinutes: 45,
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    hostname: 'linkedin.com',
    color: '#0A66C2',
    defaultLimitMinutes: 60,
  },
  snapchat: {
    id: 'snapchat',
    name: 'Snapchat',
    hostname: 'snapchat.com',
    color: '#FFFC00',
    defaultLimitMinutes: 45,
  },
};

const STORAGE_KEYS = {
  SETTINGS: 'settings',
  USAGE: 'usage',
  TRACKING: 'tracking',
  HISTORY_INDEX: 'historyIndex',
  FOCUS_MODE: 'focusMode',
};

const ALARM_NAMES = {
  TICK: 'smt-tick',
  DAILY_RESET: 'smt-daily-reset',
  BREAK_CHECK: 'smt-break-check',
};

const DEFAULT_SETTINGS = {
  globalEnabled: true,
  notificationsEnabled: true,
  overlayEnabled: true,
  badgeEnabled: true,
  darkMode: 'system',
  idleThresholdSeconds: 300,
  focusModeEnabled: false,
  focusModeAction: 'block',
  breakReminders: {
    enabled: false,
    intervalMinutes: 25,
    breakDurationMinutes: 5,
  },
  schedule: {
    enabled: false,
    workHours: { start: '09:00', end: '17:00' },
    workDays: [1, 2, 3, 4, 5],
    workLimits: {},
    personalLimits: {},
  },
  categories: {},
  platforms: Object.fromEntries(
    Object.entries(PLATFORMS).map(([id, p]) => [
      id,
      { limitSeconds: p.defaultLimitMinutes * 60, enabled: true },
    ])
  ),
};

const MESSAGES = {
  GET_USAGE_DATA: 'GET_USAGE_DATA',
  UPDATE_SETTINGS: 'UPDATE_SETTINGS',
  FLUSH_AND_GET: 'FLUSH_AND_GET',
  SHOW_OVERLAY: 'SHOW_OVERLAY',
  RESET_USAGE: 'RESET_USAGE',
  TOGGLE_TRACKING: 'TOGGLE_TRACKING',
  ACTIVATE_FOCUS_MODE: 'ACTIVATE_FOCUS_MODE',
  CHECK_FOCUS_MODE: 'CHECK_FOCUS_MODE',
  FOCUS_MODE_GRACE: 'FOCUS_MODE_GRACE',
  GET_HISTORY: 'GET_HISTORY',
  EXPORT_DATA: 'EXPORT_DATA',
};

const STALE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
const TICK_INTERVAL_MINUTES = 0.5; // 30 seconds
const HISTORY_RETENTION_DAYS = 90;
const BREAK_CHECK_INTERVAL_MINUTES = 1;
const FOCUS_GRACE_MINUTES = 5;
