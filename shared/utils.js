function identifyPlatform(url) {
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    for (const [id, platform] of Object.entries(PLATFORMS)) {
      if (hostname === platform.hostname || hostname.endsWith('.' + platform.hostname)) {
        return id;
      }
      if (platform.altHostnames) {
        for (const alt of platform.altHostnames) {
          if (hostname === alt || hostname.endsWith('.' + alt)) {
            return id;
          }
        }
      }
    }
  } catch {
    // invalid URL
  }
  return null;
}

function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

function formatBadgeTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h`;
  }
  return `${minutes}m`;
}

function getTodayString(date) {
  const d = date || new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getHistoryKey(dateString) {
  return `history_${dateString}`;
}

function createFreshUsage() {
  const platformUsage = {};
  for (const id of Object.keys(PLATFORMS)) {
    platformUsage[id] = {
      totalSeconds: 0,
      warned80: false,
      warned100: false,
    };
  }
  return {
    date: getTodayString(),
    platforms: platformUsage,
  };
}

function getPercentage(seconds, limitSeconds) {
  if (limitSeconds <= 0) return 0;
  return Math.min((seconds / limitSeconds) * 100, 100);
}

function getProgressColor(percentage) {
  if (percentage >= 100) return '#ef4444';
  if (percentage >= 80) return '#f97316';
  if (percentage >= 60) return '#eab308';
  return '#22c55e';
}

function getBadgeColor(percentage) {
  if (percentage >= 100) return '#ef4444';
  if (percentage >= 80) return '#f97316';
  if (percentage >= 50) return '#eab308';
  return '#22c55e';
}

function isWorkHours(settings) {
  if (!settings.schedule?.enabled) return null;
  const now = new Date();
  const day = now.getDay();
  const workDays = settings.schedule.workDays || [1, 2, 3, 4, 5];
  if (!workDays.includes(day)) return false;

  const hours = settings.schedule.workHours;
  if (!hours?.start || !hours?.end) return false;

  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return currentTime >= hours.start && currentTime < hours.end;
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return getTodayString(d);
}
