document.addEventListener('DOMContentLoaded', async () => {
  Theme.init();

  const notificationsToggle = document.getElementById('notificationsToggle');
  const overlayToggle = document.getElementById('overlayToggle');
  const badgeToggle = document.getElementById('badgeToggle');
  const darkModeSelect = document.getElementById('darkModeSelect');
  const idleThreshold = document.getElementById('idleThreshold');
  const focusModeToggle = document.getElementById('focusModeToggle');
  const focusModeAction = document.getElementById('focusModeAction');
  const breakToggle = document.getElementById('breakToggle');
  const breakInterval = document.getElementById('breakInterval');
  const breakDuration = document.getElementById('breakDuration');
  const scheduleToggle = document.getElementById('scheduleToggle');
  const workStart = document.getElementById('workStart');
  const workEnd = document.getElementById('workEnd');
  const workDaysContainer = document.getElementById('workDays');
  const platformSettings = document.getElementById('platformSettings');
  const categoryList = document.getElementById('categoryList');
  const addCategoryBtn = document.getElementById('addCategoryBtn');
  const resetBtn = document.getElementById('resetBtn');
  const saveBtn = document.getElementById('saveBtn');
  const saveStatus = document.getElementById('saveStatus');
  const exportBtn = document.getElementById('exportBtn');
  const exportFormat = document.getElementById('exportFormat');
  const exportRange = document.getElementById('exportRange');

  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let categories = {};
  let managedFields = [];

  // Load current settings
  const response = await chrome.runtime.sendMessage({ type: MESSAGES.GET_USAGE_DATA });
  const settings = response?.settings || DEFAULT_SETTINGS;
  managedFields = settings._managedFields || [];

  // Populate general settings
  notificationsToggle.checked = settings.notificationsEnabled;
  overlayToggle.checked = settings.overlayEnabled;
  badgeToggle.checked = settings.badgeEnabled !== false;
  darkModeSelect.value = settings.darkMode || 'system';
  idleThreshold.value = settings.idleThresholdSeconds || 300;

  // Focus mode
  focusModeToggle.checked = settings.focusModeEnabled || false;
  focusModeAction.value = settings.focusModeAction || 'block';

  // Break reminders
  const br = settings.breakReminders || DEFAULT_SETTINGS.breakReminders;
  breakToggle.checked = br.enabled;
  breakInterval.value = br.intervalMinutes;
  breakDuration.value = br.breakDurationMinutes;

  // Schedule
  const sch = settings.schedule || DEFAULT_SETTINGS.schedule;
  scheduleToggle.checked = sch.enabled;
  workStart.value = sch.workHours?.start || '09:00';
  workEnd.value = sch.workHours?.end || '17:00';
  renderWorkDays(sch.workDays || [1, 2, 3, 4, 5]);

  // Platform settings
  renderPlatformSettings(settings);

  // Categories
  categories = settings.categories ? { ...settings.categories } : {};
  renderCategories();

  // Lock managed fields
  lockManagedFields();

  // Dark mode live preview
  darkModeSelect.addEventListener('change', () => {
    Theme.apply(darkModeSelect.value);
  });

  // Save settings
  saveBtn.addEventListener('click', async () => {
    const newSettings = {
      notificationsEnabled: notificationsToggle.checked,
      overlayEnabled: overlayToggle.checked,
      badgeEnabled: badgeToggle.checked,
      darkMode: darkModeSelect.value,
      idleThresholdSeconds: parseInt(idleThreshold.value, 10) || 300,
      focusModeEnabled: focusModeToggle.checked,
      focusModeAction: focusModeAction.value,
      breakReminders: {
        enabled: breakToggle.checked,
        intervalMinutes: parseInt(breakInterval.value, 10) || 25,
        breakDurationMinutes: parseInt(breakDuration.value, 10) || 5,
      },
      schedule: {
        enabled: scheduleToggle.checked,
        workHours: { start: workStart.value, end: workEnd.value },
        workDays: getSelectedWorkDays(),
      },
      categories: collectCategories(),
      platforms: {},
    };

    for (const id of Object.keys(PLATFORMS)) {
      const enabledEl = document.getElementById(`smt-enabled-${id}`);
      const limitEl = document.getElementById(`smt-limit-${id}`);
      const minutes = parseInt(limitEl.value, 10);

      newSettings.platforms[id] = {
        enabled: enabledEl.checked,
        limitSeconds: (isNaN(minutes) || minutes < 1 ? 1 : minutes) * 60,
      };
    }

    const result = await chrome.runtime.sendMessage({
      type: MESSAGES.UPDATE_SETTINGS,
      settings: newSettings,
    });

    if (result?.success) {
      saveStatus.textContent = 'Settings saved!';
      A11y.announce('Settings saved successfully');
      setTimeout(() => { saveStatus.textContent = ''; }, 2000);
    } else if (result?.error) {
      saveStatus.textContent = 'Error: ' + result.error;
      saveStatus.style.color = 'var(--smt-danger)';
      A11y.announce('Error saving settings: ' + result.error, 'assertive');
      setTimeout(() => {
        saveStatus.textContent = '';
        saveStatus.style.color = '';
      }, 3000);
    }
  });

  // Reset usage
  resetBtn.addEventListener('click', async () => {
    if (confirm('Reset all usage data for today? This cannot be undone.')) {
      const result = await chrome.runtime.sendMessage({ type: MESSAGES.RESET_USAGE });
      if (result?.success) {
        saveStatus.textContent = 'Usage data reset!';
        A11y.announce('Usage data has been reset');
        setTimeout(() => { saveStatus.textContent = ''; }, 2000);
      }
    }
  });

  // Export data
  exportBtn.addEventListener('click', async () => {
    try {
      // Check managed policy
      const managed = await chrome.storage.managed.get('exportDisabled').catch(() => ({}));
      if (managed?.exportDisabled) {
        A11y.announce('Data export is disabled by your administrator', 'assertive');
        return;
      }
    } catch { /* no managed storage */ }

    const format = exportFormat.value;
    const days = parseInt(exportRange.value, 10) || 0;

    const result = await chrome.runtime.sendMessage({
      type: MESSAGES.EXPORT_DATA,
      days: days || null,
    });

    if (!result?.history) return;

    let content, filename, mimeType;

    if (format === 'csv') {
      const rows = [['Date', 'Platform', 'Time (seconds)', 'Time (formatted)']];
      for (const day of result.history) {
        for (const [pid, pData] of Object.entries(day.platforms || {})) {
          const name = PLATFORMS[pid]?.name || pid;
          rows.push([day.date, name, Math.round(pData.totalSeconds), formatTime(pData.totalSeconds)]);
        }
      }
      content = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      filename = `smt-export-${getTodayString()}.csv`;
      mimeType = 'text/csv';
    } else {
      const exportData = {
        exportDate: getTodayString(),
        exportedAt: new Date().toISOString(),
        data: result.history,
      };
      content = JSON.stringify(exportData, null, 2);
      filename = `smt-export-${getTodayString()}.json`;
      mimeType = 'application/json';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    A11y.announce(`Data exported as ${format.toUpperCase()}`);
  });

  // Add category
  addCategoryBtn.addEventListener('click', () => {
    const catId = 'cat_' + Date.now();
    categories[catId] = { name: '', platformIds: [], limitSeconds: null };
    renderCategories();
  });

  // ── Render Functions (DOM API — no innerHTML) ──

  function renderPlatformSettings(settings) {
    platformSettings.textContent = '';

    for (const [id, platform] of Object.entries(PLATFORMS)) {
      const ps = (settings.platforms && settings.platforms[id]) || { limitSeconds: platform.defaultLimitMinutes * 60, enabled: true };
      const limitMinutes = Math.round(ps.limitSeconds / 60);
      const isForced = ps._forced === true;

      const row = document.createElement('div');
      row.className = 'smt-platform-row';
      row.setAttribute('role', 'listitem');

      const dot = document.createElement('span');
      dot.className = 'smt-platform-dot';
      dot.style.background = platform.color;
      dot.setAttribute('aria-hidden', 'true');

      const name = document.createElement('span');
      name.className = 'smt-platform-name';
      name.textContent = platform.name;

      if (isForced) {
        const badge = document.createElement('span');
        badge.className = 'smt-managed-badge';
        badge.textContent = 'Admin';
        badge.title = 'Enforced by administrator';
        name.appendChild(badge);
      }

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'smt-toggle';
      toggleLabel.title = 'Enable/disable tracking';

      const toggleInput = document.createElement('input');
      toggleInput.type = 'checkbox';
      toggleInput.id = `smt-enabled-${id}`;
      toggleInput.checked = ps.enabled;
      toggleInput.disabled = isForced;
      toggleInput.setAttribute('aria-label', `Enable tracking for ${platform.name}`);

      const toggleSlider = document.createElement('span');
      toggleSlider.className = 'smt-toggle-slider';

      toggleLabel.appendChild(toggleInput);
      toggleLabel.appendChild(toggleSlider);

      const limitInput = document.createElement('input');
      limitInput.type = 'number';
      limitInput.id = `smt-limit-${id}`;
      limitInput.className = 'smt-limit-input';
      limitInput.value = limitMinutes;
      limitInput.min = '1';
      limitInput.max = '1440';
      limitInput.setAttribute('aria-label', `Daily limit for ${platform.name} in minutes`);

      const unit = document.createElement('span');
      unit.className = 'smt-unit';
      unit.textContent = 'min';

      row.appendChild(dot);
      row.appendChild(name);
      row.appendChild(toggleLabel);
      row.appendChild(limitInput);
      row.appendChild(unit);

      platformSettings.appendChild(row);
    }
  }

  function renderWorkDays(selectedDays) {
    workDaysContainer.textContent = '';
    for (let i = 0; i < 7; i++) {
      const label = document.createElement('label');
      label.className = 'smt-day-checkbox';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = i;
      cb.checked = selectedDays.includes(i);
      cb.setAttribute('aria-label', DAY_NAMES[i]);

      const text = document.createTextNode(DAY_NAMES[i]);

      label.appendChild(cb);
      label.appendChild(text);
      workDaysContainer.appendChild(label);
    }
  }

  function getSelectedWorkDays() {
    const days = [];
    const checkboxes = workDaysContainer.querySelectorAll('input[type="checkbox"]');
    checkboxes.forEach((cb) => {
      if (cb.checked) days.push(parseInt(cb.value, 10));
    });
    return days;
  }

  function renderCategories() {
    categoryList.textContent = '';

    for (const [catId, cat] of Object.entries(categories)) {
      const item = document.createElement('div');
      item.className = 'smt-category-item';
      item.setAttribute('role', 'listitem');

      const header = document.createElement('div');
      header.className = 'smt-category-header';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'smt-category-name-input';
      nameInput.value = cat.name || '';
      nameInput.placeholder = 'Category name';
      nameInput.dataset.catId = catId;
      nameInput.setAttribute('aria-label', 'Category name');

      const removeBtn = document.createElement('button');
      removeBtn.className = 'smt-btn smt-btn-danger smt-btn-small';
      removeBtn.textContent = 'Remove';
      removeBtn.setAttribute('aria-label', `Remove category ${cat.name || ''}`);
      removeBtn.addEventListener('click', () => {
        delete categories[catId];
        renderCategories();
      });

      header.appendChild(nameInput);
      header.appendChild(removeBtn);

      const platformsDiv = document.createElement('div');
      platformsDiv.className = 'smt-category-platforms';

      for (const [pid, platform] of Object.entries(PLATFORMS)) {
        const label = document.createElement('label');
        label.className = 'smt-category-platform-checkbox';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = pid;
        cb.checked = (cat.platformIds || []).includes(pid);
        cb.dataset.catId = catId;
        cb.setAttribute('aria-label', `Include ${platform.name}`);

        const text = document.createTextNode(platform.name);
        label.appendChild(cb);
        label.appendChild(text);
        platformsDiv.appendChild(label);
      }

      const limitRow = document.createElement('div');
      limitRow.className = 'smt-category-limit-row';

      const limitLabel = document.createTextNode('Category limit (min): ');
      const limitInput = document.createElement('input');
      limitInput.type = 'number';
      limitInput.className = 'smt-limit-input';
      limitInput.value = cat.limitSeconds ? Math.round(cat.limitSeconds / 60) : '';
      limitInput.placeholder = 'None';
      limitInput.min = '1';
      limitInput.max = '1440';
      limitInput.dataset.catId = catId;
      limitInput.setAttribute('aria-label', 'Category time limit in minutes');

      limitRow.appendChild(limitLabel);
      limitRow.appendChild(limitInput);

      item.appendChild(header);
      item.appendChild(platformsDiv);
      item.appendChild(limitRow);
      categoryList.appendChild(item);
    }
  }

  function collectCategories() {
    const result = {};
    const items = categoryList.querySelectorAll('.smt-category-item');
    items.forEach((item) => {
      const nameInput = item.querySelector('.smt-category-name-input');
      const catId = nameInput.dataset.catId;
      const name = nameInput.value.trim();
      if (!name) return;

      const platformIds = [];
      item.querySelectorAll('.smt-category-platform-checkbox input:checked').forEach((cb) => {
        platformIds.push(cb.value);
      });

      const limitInput = item.querySelector('.smt-category-limit-row input');
      const limitMin = parseInt(limitInput.value, 10);
      const limitSeconds = (isNaN(limitMin) || limitMin < 1) ? null : limitMin * 60;

      result[catId] = { name, platformIds, limitSeconds };
    });
    return result;
  }

  function lockManagedFields() {
    if (managedFields.includes('globalEnabled')) {
      // Could show indicator — for now just note
    }
    if (managedFields.includes('focusModeEnabled')) {
      focusModeToggle.disabled = true;
      focusModeToggle.parentElement.title = 'Enforced by administrator';
    }
  }
});
