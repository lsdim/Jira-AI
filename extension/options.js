// options.js

const DEFAULT_NEW_FRONT_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSXqGQGGayPzNjjBM0xIaC99ZEHZj4FmHVoTHStqZ98U1EWVWoX8T7ZwAl_39YOCwfy-1748Sqn2WdU/pub?gid=121663815&single=true&output=csv';

// Логіка закладок
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.tab-btn, .tab-content').forEach(el => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  };
});

// Збереження налаштувань
document.getElementById('save').onclick = () => {
  const settings = {
    geminiApiKey: document.getElementById('apiKey').value,
    userPrompt: document.getElementById('prompt').value,
    sheetsUrl: document.getElementById('sheetsUrl').value,
    enableQueueTooltip: document.getElementById('enableTooltip').checked,
    enableTakeInProgressBtn: document.getElementById('enableTakeInProgressBtn').checked,
    enableBulkReturnL1Btn: document.getElementById('enableBulkReturnL1Btn').checked,
    enableIPHighlighting: document.getElementById('enableIPHighlighting').checked,
    enablePhoneHighlighting: document.getElementById('enablePhoneHighlighting').checked,
    enableBarcodeHighlighting: document.getElementById('enableBarcodeHighlighting').checked,
    enableExtraHighlighting: document.getElementById('enableExtraHighlighting').checked,
    enablePCHighlighting: document.getElementById('enablePCHighlighting').checked,
    enableAttachmentFiltering: document.getElementById('enableAttachmentFiltering').checked,
    enableCalling: document.getElementById('enableCalling').checked,
    callPrefix: document.getElementById('callPrefix').value,
    enableTacticalRmm: document.getElementById('enableTacticalRmm').checked,
    tacticalRmmPrefix: document.getElementById('tacticalRmmPrefix').value.trim(),
    enableVpzAvailability: document.getElementById('enableVpzAvailability').checked,
    zabbixUrl: document.getElementById('zabbixUrl').value.trim() || 'http://10.255.122.161/zabbix/api_jsonrpc.php',
    zabbixToken: document.getElementById('zabbixToken').value.trim(),
    // Нові налаштування оформлення
    enableGreeting: document.getElementById('enableGreeting').checked,
    greetingText: document.getElementById('greetingText').value,
    enableConsultNote: document.getElementById('enableConsultNote').checked,
    consultNoteText: document.getElementById('consultNoteText').value,
    enableSignature: document.getElementById('enableSignature').checked,
    signatureText: document.getElementById('signatureText').value,
    enableComplexity: document.getElementById('enableComplexity').checked,
    enableAiEvaluation: document.getElementById('enableAiEvaluation').checked,
    enableReminders: document.getElementById('enableReminders').checked,
    // Налаштування відстеження SLA
    enableSlaTracking: document.getElementById('enableSlaTracking').checked,
    enableSlaNotifications: document.getElementById('enableSlaNotifications').checked,
    slaThresholdMinutes: Number(document.getElementById('slaThresholdMinutes').value) || 30,
    enableSlaHighlighting: document.getElementById('enableSlaHighlighting').checked,
    enableSlaTopBadge: document.getElementById('enableSlaTopBadge').checked,
    // Налаштування перевірки сервісів
    enableServiceValidation: document.getElementById('enableServiceValidation').checked,
    servicesCsvUrl: document.getElementById('servicesCsvUrl').value.trim(),
    // Налаштування міток ВПЗ (Новий фронт / АРМ ВЗ)
    enableNewFrontBadge: document.getElementById('enableNewFrontBadge').checked,
    newFrontCsvUrl: document.getElementById('newFrontCsvUrl').value.trim() || DEFAULT_NEW_FRONT_CSV_URL
  };

  chrome.storage.local.set(settings, () => {
    const status = document.getElementById('status');
    status.textContent = '✅ Збережено';
    setTimeout(() => { status.textContent = ''; }, 2000);
  });
};

// Завантаження налаштувань
function loadOptions() {
  const versionEl = document.getElementById('extVersion');
  if (versionEl && chrome?.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  chrome.storage.local.get({
    geminiApiKey: '',
    userPrompt: '',
    sheetsUrl: '',
    enableQueueTooltip: true,
    enableTakeInProgressBtn: true,
    enableBulkReturnL1Btn: false,
    enableIPHighlighting: true,
    enablePhoneHighlighting: true,
    enableBarcodeHighlighting: true,
    enableExtraHighlighting: true,
    enablePCHighlighting: true,
    enableAttachmentFiltering: true, // За замовчуванням увімкнено
    enableCalling: false,
    callPrefix: 'callto:',
    enableTacticalRmm: true,
    tacticalRmmPrefix: 'https://50-tactical-rmm-a.ukrposhta.loc/c/',
    enableVpzAvailability: true,
    zabbixUrl: 'http://10.255.122.161/zabbix/api_jsonrpc.php',
    zabbixToken: '',
    enableGreeting: true,
    greetingText: 'Добрий день',
    enableConsultNote: true,
    consultNoteText: 'Дане звернення буде закрито. Центр звернень користувачів приймає та обробляє заявки які стосуються виключно ІТ питань та проблем що виникли на робочому пристрої співробітників, надіслані через корпоративні методи зв\'язку',
    enableSignature: true,
    signatureText: 'З повагою, ІТ підтримка АТ "Укрпошта"',
    enableComplexity: false,
    enableAiEvaluation: false,
    enableReminders: true,
    // Значення за замовчуванням для SLA
    enableSlaTracking: false,
    enableSlaNotifications: true,
    slaThresholdMinutes: 30,
    enableSlaHighlighting: true,
    enableSlaTopBadge: true,
    // Значення за замовчуванням для перевірки сервісів
    enableServiceValidation: false,
    servicesCsvUrl: '',
    cachedAllowedServices: null,
    lastServicesCacheUpdate: 0,
    servicesCacheError: '',
    // Значення за замовчуванням для міток ВПЗ (Новий фронт / АРМ ВЗ)
    enableNewFrontBadge: false,
    newFrontCsvUrl: DEFAULT_NEW_FRONT_CSV_URL,
    cachedNewFrontStats: null,
    lastNewFrontCacheUpdate: 0,
    newFrontCacheError: ''
  }, (items) => {
    document.getElementById('apiKey').value = items.geminiApiKey;
    document.getElementById('prompt').value = items.userPrompt || window.DEFAULT_PROMPT || '';
    document.getElementById('sheetsUrl').value = items.sheetsUrl;
    document.getElementById('enableTooltip').checked = items.enableQueueTooltip;
    document.getElementById('enableTakeInProgressBtn').checked = items.enableTakeInProgressBtn;
    document.getElementById('enableBulkReturnL1Btn').checked = Boolean(items.enableBulkReturnL1Btn);
    document.getElementById('enableIPHighlighting').checked = items.enableIPHighlighting;
    document.getElementById('enablePhoneHighlighting').checked = items.enablePhoneHighlighting;
    document.getElementById('enableBarcodeHighlighting').checked = items.enableBarcodeHighlighting;
    document.getElementById('enableExtraHighlighting').checked = items.enableExtraHighlighting;
    document.getElementById('enablePCHighlighting').checked = items.enablePCHighlighting;
    document.getElementById('enableAttachmentFiltering').checked = items.enableAttachmentFiltering;
    document.getElementById('enableCalling').checked = items.enableCalling;
    document.getElementById('callPrefix').value = items.callPrefix;
    document.getElementById('enableTacticalRmm').checked = items.enableTacticalRmm !== false;
    document.getElementById('tacticalRmmPrefix').value = items.tacticalRmmPrefix || 'https://50-tactical-rmm-a.ukrposhta.loc/c/';
    document.getElementById('enableVpzAvailability').checked = items.enableVpzAvailability !== false;
    document.getElementById('zabbixUrl').value = items.zabbixUrl || 'http://10.255.122.161/zabbix/api_jsonrpc.php';
    document.getElementById('zabbixToken').value = items.zabbixToken || '';
    
    document.getElementById('enableGreeting').checked = items.enableGreeting;
    document.getElementById('greetingText').value = items.greetingText;
    document.getElementById('enableConsultNote').checked = items.enableConsultNote;
    document.getElementById('consultNoteText').value = items.consultNoteText;
    document.getElementById('enableSignature').checked = items.enableSignature;
    document.getElementById('signatureText').value = items.signatureText;
    document.getElementById('enableComplexity').checked = items.enableComplexity !== false;
    document.getElementById('enableAiEvaluation').checked = Boolean(items.enableAiEvaluation);
    document.getElementById('enableReminders').checked = items.enableReminders !== false;

    // SLA поля
    document.getElementById('enableSlaTracking').checked = items.enableSlaTracking;
    document.getElementById('enableSlaNotifications').checked = items.enableSlaNotifications !== false;
    document.getElementById('slaThresholdMinutes').value = items.slaThresholdMinutes || 30;
    document.getElementById('enableSlaHighlighting').checked = items.enableSlaHighlighting !== false;
    document.getElementById('enableSlaTopBadge').checked = items.enableSlaTopBadge !== false;

    // Поля перевірки сервісів
    document.getElementById('enableServiceValidation').checked = Boolean(items.enableServiceValidation);
    document.getElementById('servicesCsvUrl').value = items.servicesCsvUrl || '';
    renderServicesCacheInfo(items.cachedAllowedServices, items.lastServicesCacheUpdate, items.servicesCacheError);
    toggleServiceFields(Boolean(items.enableServiceValidation));

    if (items.servicesCsvUrl && (!Array.isArray(items.cachedAllowedServices) || items.cachedAllowedServices.length === 0)) {
      refreshServicesCacheFromUI();
    }

    // Оновлюємо активність полів при завантаженні
    toggleSlaFields(items.enableSlaTracking);

    // Поля міток ВПЗ (Новий фронт / АРМ ВЗ)
    document.getElementById('enableNewFrontBadge').checked = Boolean(items.enableNewFrontBadge);
    document.getElementById('newFrontCsvUrl').value = items.newFrontCsvUrl || DEFAULT_NEW_FRONT_CSV_URL;
    renderNewFrontCacheInfo(items.cachedNewFrontStats, items.lastNewFrontCacheUpdate, items.newFrontCacheError);
  });
}

// Функція для керування активністю полів SLA
function toggleSlaFields(enabled) {
  const fields = [
    'slaThresholdMinutes',
    'enableSlaNotifications',
    'enableSlaHighlighting',
    'enableSlaTopBadge'
  ];
  fields.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.disabled = !enabled;
      // Додаємо візуальний ефект неактивності для батьківського контейнера, якщо потрібно
      const wrapper = el.closest('.field-group, .switch-wrapper');
      if (wrapper) {
        wrapper.style.opacity = enabled ? '1' : '0.5';
        wrapper.style.pointerEvents = enabled ? 'auto' : 'none';
      }
    }
  });
}

// Слухач для головного перемикача SLA
document.getElementById('enableSlaTracking').addEventListener('change', (e) => {
  toggleSlaFields(e.target.checked);
});

function renderServicesCacheInfo(cachedServices, lastUpdate, cacheError) {
  const hasCache = Array.isArray(cachedServices) && cachedServices.length > 0;
  const listToDisplay = hasCache ? cachedServices : [];
  document.getElementById('allowedServices').value = listToDisplay.join('\n');

  const statusEl = document.getElementById('servicesCacheStatus');
  if (!statusEl) return;

  if (cacheError) {
    statusEl.style.color = '#bf2600';
    statusEl.textContent = hasCache
      ? `⚠️ Помилка оновлення: ${cacheError} (використовується кеш: ${listToDisplay.length})`
      : `⚠️ Помилка оновлення: ${cacheError}`;
  } else if (hasCache && lastUpdate) {
    statusEl.style.color = '#006644';
    const dt = new Date(lastUpdate).toLocaleString('uk-UA');
    statusEl.textContent = `✅ Завантажено сервісів: ${cachedServices.length} • Оновлено: ${dt}`;
  } else {
    statusEl.style.color = '#6b778c';
    statusEl.textContent = 'Перелік сервісів не завантажено. Вкажіть посилання на Google Таблицю та оновіть кеш.';
  }
}

function refreshServicesCacheFromUI() {
  const refreshBtn = document.getElementById('refreshServicesBtn');
  const statusEl = document.getElementById('servicesCacheStatus');
  const urlVal = document.getElementById('servicesCsvUrl').value.trim();

  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳ Оновлення...';
  }
  if (statusEl) {
    statusEl.style.color = '#6b778c';
    statusEl.textContent = 'Завантаження переліку сервісів з Google Таблиці...';
  }

  chrome.storage.local.set({ servicesCsvUrl: urlVal }, () => {
    chrome.runtime.sendMessage({ action: 'refreshServicesCache' }, (resp) => {
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.textContent = '🔄 Оновити зараз';
      }
      if (chrome.runtime.lastError || !resp?.ok) {
        const errMsg = chrome.runtime.lastError?.message || resp?.error || 'Не вдалося оновити список';
        chrome.storage.local.get({ cachedAllowedServices: null, lastServicesCacheUpdate: 0 }, (items) => {
          renderServicesCacheInfo(items.cachedAllowedServices, items.lastServicesCacheUpdate, errMsg);
        });
        return;
      }
      renderServicesCacheInfo(resp.services, Date.now(), '');
    });
  });
}

function toggleServiceFields(enabled) {
  ['servicesCsvUrl', 'resetServicesBtn', 'refreshServicesBtn', 'allowedServices'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !enabled;
  });
  const tab = document.getElementById('services');
  if (tab) {
    tab.querySelectorAll('.field-group').forEach(group => {
      group.style.opacity = enabled ? '1' : '0.5';
      group.style.pointerEvents = enabled ? 'auto' : 'none';
    });
  }
}

document.getElementById('enableServiceValidation').addEventListener('change', (e) => {
  toggleServiceFields(e.target.checked);
});

document.getElementById('resetServicesBtn').addEventListener('click', () => {
  document.getElementById('servicesCsvUrl').value = '';
});

document.getElementById('refreshServicesBtn').addEventListener('click', () => {
  refreshServicesCacheFromUI();
});

function renderNewFrontCacheInfo(stats, lastUpdate, cacheError) {
  const statusEl = document.getElementById('newFrontCacheStatus');
  if (!statusEl) return;
  const hasStats = stats && typeof stats.total === 'number' && stats.total > 0;

  if (cacheError) {
    statusEl.style.color = '#bf2600';
    statusEl.textContent = hasStats
      ? `⚠️ Помилка: ${cacheError} (кеш: ${stats.total} ВПЗ)`
      : `⚠️ Помилка оновлення: ${cacheError}`;
  } else if (hasStats && lastUpdate) {
    statusEl.style.color = '#006644';
    const dt = new Date(lastUpdate).toLocaleString('uk-UA');
    statusEl.textContent = `✅ ВПЗ: ${stats.total} (НФ: ${stats.newFront}, АРМ: ${stats.armVz}) • Оновлено: ${dt}`;
  } else {
    statusEl.style.color = '#6b778c';
    statusEl.textContent = 'Дані ще не завантажено. Натисніть «Оновити».';
  }
}

function refreshNewFrontCacheFromUI() {
  const refreshBtn = document.getElementById('refreshNewFrontBtn');
  const statusEl = document.getElementById('newFrontCacheStatus');
  const urlVal = document.getElementById('newFrontCsvUrl').value.trim() || DEFAULT_NEW_FRONT_CSV_URL;

  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = '⏳...';
  }
  if (statusEl) {
    statusEl.style.color = '#6b778c';
    statusEl.textContent = 'Завантаження таблиці ВПЗ...';
  }

  chrome.storage.local.set({ newFrontCsvUrl: urlVal }, () => {
    chrome.runtime.sendMessage({ action: 'refreshNewFrontCache' }, (resp) => {
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.textContent = '🔄 Оновити';
      }
      if (chrome.runtime.lastError || !resp?.ok) {
        const errMsg = chrome.runtime.lastError?.message || resp?.error || 'Не вдалося оновити';
        chrome.storage.local.get({ cachedNewFrontStats: null, lastNewFrontCacheUpdate: 0 }, (items) => {
          renderNewFrontCacheInfo(items.cachedNewFrontStats, items.lastNewFrontCacheUpdate, errMsg);
        });
        return;
      }
      renderNewFrontCacheInfo(resp.stats, Date.now(), '');
    });
  });
}

document.getElementById('refreshNewFrontBtn').addEventListener('click', () => {
  refreshNewFrontCacheFromUI();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.cachedAllowedServices || changes.lastServicesCacheUpdate || changes.servicesCacheError)) {
    chrome.storage.local.get({ cachedAllowedServices: null, lastServicesCacheUpdate: 0, servicesCacheError: '' }, (items) => {
      renderServicesCacheInfo(items.cachedAllowedServices, items.lastServicesCacheUpdate, items.servicesCacheError);
    });
  }
  if (area === 'local' && (changes.cachedNewFrontStats || changes.lastNewFrontCacheUpdate || changes.newFrontCacheError)) {
    chrome.storage.local.get({ cachedNewFrontStats: null, lastNewFrontCacheUpdate: 0, newFrontCacheError: '' }, (items) => {
      renderNewFrontCacheInfo(items.cachedNewFrontStats, items.lastNewFrontCacheUpdate, items.newFrontCacheError);
    });
  }
});

document.addEventListener('DOMContentLoaded', loadOptions);
