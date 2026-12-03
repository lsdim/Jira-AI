// options.js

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
    enableIPHighlighting: document.getElementById('enableIPHighlighting').checked,
    enablePhoneHighlighting: document.getElementById('enablePhoneHighlighting').checked,
    enableBarcodeHighlighting: document.getElementById('enableBarcodeHighlighting').checked,
    enableExtraHighlighting: document.getElementById('enableExtraHighlighting').checked,
    enableAttachmentFiltering: document.getElementById('enableAttachmentFiltering').checked,
    enableCalling: document.getElementById('enableCalling').checked,
    callPrefix: document.getElementById('callPrefix').value,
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
    allowedServices: document.getElementById('allowedServices').value
  };

  chrome.storage.local.set(settings, () => {
    const status = document.getElementById('status');
    status.textContent = '✅ Збережено';
    setTimeout(() => { status.textContent = ''; }, 2000);
  });
};

// Завантаження налаштувань
function loadOptions() {
  chrome.storage.local.get({
    geminiApiKey: '',
    userPrompt: '',
    sheetsUrl: '',
    enableQueueTooltip: true,
    enableTakeInProgressBtn: true,
    enableIPHighlighting: true,
    enablePhoneHighlighting: true,
    enableBarcodeHighlighting: true,
    enableExtraHighlighting: true,
    enableAttachmentFiltering: true, // За замовчуванням увімкнено
    enableCalling: false,
    callPrefix: 'callto:',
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
    enableServiceValidation: true,
    allowedServices: null
  }, (items) => {
    document.getElementById('apiKey').value = items.geminiApiKey;
    document.getElementById('prompt').value = items.userPrompt || window.DEFAULT_PROMPT || '';
    document.getElementById('sheetsUrl').value = items.sheetsUrl;
    document.getElementById('enableTooltip').checked = items.enableQueueTooltip;
    document.getElementById('enableTakeInProgressBtn').checked = items.enableTakeInProgressBtn;
    document.getElementById('enableIPHighlighting').checked = items.enableIPHighlighting;
    document.getElementById('enablePhoneHighlighting').checked = items.enablePhoneHighlighting;
    document.getElementById('enableBarcodeHighlighting').checked = items.enableBarcodeHighlighting;
    document.getElementById('enableExtraHighlighting').checked = items.enableExtraHighlighting;
    document.getElementById('enableAttachmentFiltering').checked = items.enableAttachmentFiltering;
    document.getElementById('enableCalling').checked = items.enableCalling;
    document.getElementById('callPrefix').value = items.callPrefix;
    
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
    document.getElementById('enableServiceValidation').checked = items.enableServiceValidation !== false;
    const defaultServicesText = (window.DEFAULT_ALLOWED_SERVICES || []).join('\n');
    document.getElementById('allowedServices').value = typeof items.allowedServices === 'string'
      ? items.allowedServices
      : defaultServicesText;
    toggleServiceFields(items.enableServiceValidation !== false);

    // Оновлюємо активність полів при завантаженні
    toggleSlaFields(items.enableSlaTracking);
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

function toggleServiceFields(enabled) {
  ['allowedServices', 'resetServicesBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !enabled;
  });
  const container = document.getElementById('allowedServices')?.closest('.field-group');
  if (container) {
    container.style.opacity = enabled ? '1' : '0.5';
    container.style.pointerEvents = enabled ? 'auto' : 'none';
  }
}

document.getElementById('enableServiceValidation').addEventListener('change', (e) => {
  toggleServiceFields(e.target.checked);
});

document.getElementById('resetServicesBtn').addEventListener('click', () => {
  document.getElementById('allowedServices').value = (window.DEFAULT_ALLOWED_SERVICES || []).join('\n');
});

document.addEventListener('DOMContentLoaded', loadOptions);
