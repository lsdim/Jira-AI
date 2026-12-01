// extension/reminders.js
// Модуль нагадувань для заявок Jira

(function () {
  'use strict';

  console.log('[Jira AI Helper] reminders.js завантажено');

  let cachedSettings = {
    enableReminders: true,
    reminders: {} // { issueKey: { time: timestamp, note: '...', summary: '...', reporterName: '...' } }
  };

  // Сесійний список закритих карток на поточній вкладці (як у модулі SLA)
  const sessionClosedReminders = new Set();

  let uiIntervalId = null;
  let loopIntervalId = null;

  function isExtensionContextValid() {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  }

  function stopIntervalsIfInvalid() {
    if (isExtensionContextValid()) return false;
    if (uiIntervalId) {
      clearInterval(uiIntervalId);
      uiIntervalId = null;
    }
    if (loopIntervalId) {
      clearInterval(loopIntervalId);
      loopIntervalId = null;
    }
    return true;
  }

  // Завантаження налаштувань
  async function loadSettings() {
    return new Promise((resolve) => {
      if (!isExtensionContextValid()) {
        resolve(cachedSettings);
        return;
      }
      try {
        chrome.storage.local.get({
          enableReminders: true,
          reminders: {}
        }, (items) => {
          if (!isExtensionContextValid()) {
            resolve(cachedSettings);
            return;
          }
          cachedSettings = items;
          resolve(items);
        });
      } catch (_) {
        resolve(cachedSettings);
      }
    });
  }

  // Ініціалізація модуля
  async function initReminders() {
    if (!isExtensionContextValid()) return;
    await loadSettings();

    // Завжди запускаємо інтервали
    uiIntervalId = setInterval(() => {
      if (stopIntervalsIfInvalid()) return;
      checkAndInjectUI();
    }, 1000);
    loopIntervalId = setInterval(() => {
      if (stopIntervalsIfInvalid()) return;
      checkRemindersLoop();
    }, 10000); // Перевіряємо кожні 10 секунд
    checkRemindersLoop();

    // Слухаємо зміни в налаштуваннях у реальному часі для всіх вкладок
    if (isExtensionContextValid() && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (!isExtensionContextValid()) return;
        if (areaName === 'local') {
          if (changes.enableReminders) {
            cachedSettings.enableReminders = changes.enableReminders.newValue;
            console.log('[Jira AI Reminders] Статус модуля змінено:', cachedSettings.enableReminders);
            checkAndInjectUI();
            checkRemindersLoop();
          }
          if (changes.reminders) {
            cachedSettings.reminders = changes.reminders.newValue || {};
            updateRemindersTopBadge();
            checkRemindersLoop(); // Миттєво синхронізуємо тоасти на всіх відкритих вкладках!
          }
        }
      });
    }
  }

  // Ін’єкція або оновлення кнопки нагадування біля opsbar-transitions_more
  function checkAndInjectUI() {
    const transitionsMore = document.getElementById('opsbar-transitions_more');
    const currentKey = getCurrentIssueKey();
    let btn = document.getElementById('jira-ai-reminder-btn');

    // Якщо модуль вимкнено — видаляємо всі елементи та виходимо
    if (!cachedSettings.enableReminders) {
      if (btn) btn.remove();
      const badgeWrapper = document.getElementById('jira-ai-reminders-top-badge-wrapper');
      if (badgeWrapper) badgeWrapper.style.display = 'none';
      const dropdown = document.getElementById('jira-ai-reminders-dropdown');
      if (dropdown) dropdown.remove();
      return;
    }

    if (transitionsMore) {
      if (!btn) {
        const parent = transitionsMore.parentNode;
        if (parent) {
          btn = document.createElement('a');
          btn.id = 'jira-ai-reminder-btn';
          btn.className = 'aui-button jira-ai-reminder-btn';
          btn.href = '#';
          btn.style.marginLeft = '8px';
          
          btn.onclick = (e) => {
            e.preventDefault();
            openReminderModal(currentKey);
          };

          const firstRangeBtn = document.getElementById('jira-ai-take-dropdown-wrap') ||
            document.getElementById('jira-ai-assign-bulk-btn');
          if (firstRangeBtn && firstRangeBtn.parentNode === parent) {
            parent.insertBefore(btn, firstRangeBtn);
          } else {
            parent.appendChild(btn);
          }
        }
      }

      if (btn) {
        const hasActive = Boolean(currentKey && cachedSettings.reminders && cachedSettings.reminders[currentKey]);
        btn.classList.add('jira-ai-reminder-btn');
        btn.classList.toggle('is-active', hasActive);
        if (hasActive) {
          btn.innerHTML = '<span class="aui-icon aui-icon-small aui-iconfont-time" style="margin-right: 4px;"></span>Нагадування активне';
        } else {
          btn.innerHTML = '<span class="aui-icon aui-icon-small aui-iconfont-time" style="margin-right: 4px;"></span>Нагадування';
        }
      }
    }

    updateRemindersTopBadge();
  }

  function getCurrentIssueKey() {
    const match = window.location.href.match(/\/([A-Z0-9]+-\d+)(?:\/|$|\?|\#)/i) || window.location.href.match(/([A-Z0-9]+-\d+)/i);
    return match ? match[1] : null;
  }

  // Модальне вікно нагадування
  async function openReminderModal(issueKey) {
    if (!issueKey) {
      alert('Не вдалося визначити ключ заявки!');
      return;
    }

    if (document.getElementById('jira-ai-reminder-modal')) return;

    await loadSettings();
    const existing = cachedSettings.reminders[issueKey] || { time: '', note: '' };

    let defaultDateTime = '';
    if (existing.time) {
      const d = new Date(existing.time);
      const pad = (n) => String(n).padStart(2, '0');
      defaultDateTime = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } else {
      const d = new Date(Date.now() + 3600000);
      const pad = (n) => String(n).padStart(2, '0');
      defaultDateTime = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    // Спробуємо одразу витягнути summary та reporter для кешування
    let fetchedSummary = existing.summary || '';
    let fetchedReporter = existing.reporterName || '';
    try {
      const resp = await fetch(`/rest/api/2/issue/${issueKey}?fields=summary,reporter`);
      if (resp.ok) {
        const issueJson = await resp.json();
        fetchedSummary = issueJson.fields?.summary || fetchedSummary;
        fetchedReporter = issueJson.fields?.reporter?.displayName || fetchedReporter;
      }
    } catch (e) {
      // ігноруємо
    }

    const modal = document.createElement('div');
    modal.id = 'jira-ai-reminder-modal';
    modal.className = 'jira-ai-whats-new-overlay';
    modal.innerHTML = `
      <div class="jira-ai-whats-new-modal" style="width: 450px;">
        <div class="jira-ai-whats-new-header">
          <h3>⏱️ Нагадування для ${issueKey}</h3>
        </div>
        <div class="jira-ai-whats-new-body">
          <div class="field-group" style="margin-bottom: 15px;">
            <label style="display:block; font-weight:600; font-size:12px; margin-bottom:6px; color:#5e6c84;">Дата та час нагадування:</label>
            <input type="datetime-local" id="jira-reminder-time" value="${defaultDateTime}" style="width:100%; padding:8px; border:2px solid #dfe1e6; border-radius:4px; box-sizing:border-box;">
          </div>
          <div class="field-group">
            <label style="display:block; font-weight:600; font-size:12px; margin-bottom:6px; color:#5e6c84;">Замітка / Причина:</label>
            <textarea id="jira-reminder-note" placeholder="Наприклад: Передзвонити заявнику..." style="width:100%; height:90px; padding:8px; border:2px solid #dfe1e6; border-radius:4px; box-sizing:border-box; resize:vertical; font-family:inherit;">${existing.note || ''}</textarea>
          </div>
        </div>
        <div class="jira-ai-whats-new-footer">
          ${existing.time ? '<button type="button" id="jira-reminder-delete-btn" class="aui-button" style="margin-right: auto; color: #de350b;">Видалити нагадування</button>' : ''}
          <button type="button" id="jira-reminder-cancel-btn" class="aui-button">Скасувати</button>
          <button type="button" id="jira-reminder-save-btn" class="aui-button aui-button-primary">Зберегти</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#jira-reminder-cancel-btn').onclick = () => modal.remove();
    
    const deleteBtn = modal.querySelector('#jira-reminder-delete-btn');
    if (deleteBtn) {
      deleteBtn.onclick = async () => {
        delete cachedSettings.reminders[issueKey];
        await chrome.storage.local.set({ reminders: cachedSettings.reminders });
        modal.remove();
        checkAndInjectUI();
      };
    }

    modal.querySelector('#jira-reminder-save-btn').onclick = async () => {
      const timeVal = modal.querySelector('#jira-reminder-time').value;
      const noteVal = modal.querySelector('#jira-reminder-note').value;

      if (!timeVal) {
        alert('Будь ласка, вкажіть дату та час!');
        return;
      }

      const [datePart, timePart] = timeVal.split('T');
      const [year, month, day] = datePart.split('-').map(Number);
      const [hours, minutes] = timePart.split(':').map(Number);
      const timestamp = new Date(year, month - 1, day, hours, minutes).getTime();

      if (timestamp <= Date.now()) {
        alert('Час нагадування має бути в майбутньому!');
        return;
      }

      cachedSettings.reminders[issueKey] = {
        time: timestamp,
        note: noteVal,
        summary: fetchedSummary,
        reporterName: fetchedReporter,
        createdAt: Date.now()
      };

      await chrome.storage.local.set({ reminders: cachedSettings.reminders });
      modal.remove();
      checkAndInjectUI();
    };
  }

  // Обчислення та оновлення бейджа у верхньому меню
  function updateRemindersTopBadge() {
    const reminders = cachedSettings.reminders || {};
    const keys = Object.keys(reminders);
    if (keys.length === 0) {
      const wrapper = document.getElementById('jira-ai-reminders-top-badge-wrapper');
      if (wrapper) wrapper.style.display = 'none';
      return;
    }

    let wrapper = document.getElementById('jira-ai-reminders-top-badge-wrapper');
    let badge = document.getElementById('jira-ai-reminders-top-badge');

    if (!wrapper) {
      const slaBadgeWrapper = document.getElementById('jira-ai-sla-top-badge-wrapper');
      const createMenu = document.getElementById('create-menu') || document.querySelector('#header-details-user-fullname')?.parentNode;
      
      wrapper = document.createElement('li');
      wrapper.id = 'jira-ai-reminders-top-badge-wrapper';
      wrapper.className = 'jira-ai-sla-top-badge-wrapper';
      wrapper.style.display = 'inline-flex';
      wrapper.style.alignItems = 'center';

      badge = document.createElement('div');
      badge.id = 'jira-ai-reminders-top-badge';
      badge.className = 'jira-ai-sla-top-badge';
      badge.title = 'Активні нагадування';

      wrapper.appendChild(badge);

      badge.onclick = (e) => {
        e.stopPropagation();
        toggleRemindersDropdown(wrapper);
      };

      if (slaBadgeWrapper && slaBadgeWrapper.parentNode) {
        slaBadgeWrapper.parentNode.insertBefore(wrapper, slaBadgeWrapper.nextSibling);
      } else if (createMenu && createMenu.parentNode) {
        createMenu.parentNode.insertBefore(wrapper, createMenu.nextSibling);
      } else {
        document.body.appendChild(wrapper);
        wrapper.style.position = 'fixed';
        wrapper.style.top = '10px';
        wrapper.style.right = '200px';
        wrapper.style.zIndex = '10001';
      }
    }

    badge.innerHTML = `<span>⏰</span><span>Нагадування: ${keys.length}</span>`;
    wrapper.style.display = 'inline-flex';
  }

  // Випадаючий список активних нагадувань у верхньому меню
  function toggleRemindersDropdown(wrapper) {
    let dropdown = document.getElementById('jira-ai-reminders-dropdown');
    if (dropdown) {
      dropdown.remove();
      return;
    }

    dropdown = document.createElement('div');
    dropdown.id = 'jira-ai-reminders-dropdown';
    dropdown.className = 'jira-ai-sla-dropdown';

    const reminders = cachedSettings.reminders || {};
    const now = Date.now();
    const itemsHtml = Object.entries(reminders).length > 0
      ? Object.entries(reminders).map(([key, data]) => {
          const isOverdue = data.time <= now;
          const dateStr = new Date(data.time).toLocaleString('uk-UA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
          const reporter = data.reporterName ? `Заявник: ${data.reporterName}` : '';
          const summary = data.summary || '';
          const note = data.note ? `Замітка: ${data.note}` : '';

          const timeBadgeStyle = isOverdue 
            ? 'color: #bf2600; background: #ffebe6;' 
            : 'color: #0052cc; background: #deebff;';

          return `
            <div class="jira-ai-sla-dropdown-item reminder-dropdown-item" data-key="${key}" style="padding: 10px 14px; border-bottom: 1px solid #ebecf0; position: relative; cursor: pointer;" title="Натисніть, щоб редагувати нагадування">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                <a href="/browse/${key}" class="jira-ai-sla-dropdown-item-key" target="_blank" style="font-weight: 700; color: #0052cc; text-decoration: none;" onclick="event.stopPropagation();">${key}</a>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-size: 11px; font-weight: 700; ${timeBadgeStyle} padding: 1px 6px; border-radius: 10px;">${isOverdue ? '⚠️ ' : ''}${dateStr}</span>
                  <button class="jira-ai-reminder-delete-item" data-key="${key}" title="Видалити нагадування" style="background: none; border: none; color: #de350b; cursor: pointer; font-size: 14px; font-weight: bold; padding: 0 4px;" onclick="event.stopPropagation();">&times;</button>
                </div>
              </div>
              ${reporter ? `<div style="font-size: 11px; font-weight: 600; color: #5e6c84; margin-bottom: 2px;">${escapeHtml(reporter)}</div>` : ''}
              ${summary ? `<div style="font-size: 11px; color: #172b4d; font-weight: 600; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(summary)}">${escapeHtml(summary)}</div>` : ''}
              ${note ? `<div style="font-size: 11px; color: #42526e; background: #f4f5f7; padding: 4px 6px; border-radius: 3px; white-space: pre-line;">${escapeHtml(note)}</div>` : ''}
            </div>
          `;
        }).join('')
      : '<div class="jira-ai-sla-dropdown-empty">Немає активних нагадувань</div>';

    dropdown.innerHTML = `
      <div class="jira-ai-sla-dropdown-header">
        <span>⏰ Активні нагадування (${Object.keys(reminders).length})</span>
      </div>
      <div class="jira-ai-sla-dropdown-list" style="max-height: 400px; overflow-y: auto;">
        ${itemsHtml}
      </div>
    `;

    // Обробка кліку для редагування нагадування
    dropdown.querySelectorAll('.reminder-dropdown-item').forEach(item => {
      item.onclick = (e) => {
        const keyToEdit = item.getAttribute('data-key');
        if (keyToEdit) {
          dropdown.remove();
          openReminderModal(keyToEdit);
        }
      };
    });

    // Обробка кліку для кнопок видалення
    dropdown.querySelectorAll('.jira-ai-reminder-delete-item').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const keyToDelete = btn.getAttribute('data-key');
        if (keyToDelete && cachedSettings.reminders[keyToDelete]) {
          delete cachedSettings.reminders[keyToDelete];
          await chrome.storage.local.set({ reminders: cachedSettings.reminders });
          dropdown.remove();
          checkAndInjectUI();
        }
      };
    });

    wrapper.appendChild(dropdown);

    const closeListener = (e) => {
      if (!wrapper.contains(e.target)) {
        dropdown.remove();
        document.removeEventListener('click', closeListener);
      }
    };
    setTimeout(() => document.addEventListener('click', closeListener), 10);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Перевірка нагадувань у фоні (цикл)
  async function checkRemindersLoop() {
    if (!cachedSettings.enableReminders) return;
    await loadSettings();
    const reminders = cachedSettings.reminders || {};
    const now = Date.now();
    const keys = Object.keys(reminders);
    if (keys.length === 0) return;

    // 1. Перевірка статусів заявок для автовидалення закритих (оптимізовано одним запитом)
    try {
      const jql = `key in (${keys.join(',')}) AND status in (Resolved, Closed, "Опрацьована", "Закрита")`;
      const resp = await fetch(`/rest/api/2/search?jql=${encodeURIComponent(jql)}&fields=status&maxResults=100`);
      if (resp.ok) {
        const data = await resp.json();
        const solvedKeys = data.issues?.map(iss => iss.key) || [];
        
        if (solvedKeys.length > 0) {
          let changed = false;
          solvedKeys.forEach(key => {
            if (reminders[key]) {
              console.log(`[Jira AI Reminders] Автовидалення нагадування для закритої заявки: ${key}`);
              delete reminders[key];
              changed = true;
            }
          });
          if (changed) {
            await chrome.storage.local.set({ reminders: reminders });
            updateRemindersTopBadge();
          }
        }
      }
    } catch (e) {
      console.error('[Jira AI Reminders] Помилка автоперевірки статусів:', e);
    }

    // 2. Для кожного нагадування, час якого настав:
    for (const [key, data] of Object.entries(reminders)) {
      if (data.time <= now) {
        // Якщо картку ще не закрили на цій вкладці і вона ще не відображається
        if (!sessionClosedReminders.has(key)) {
          const existingCard = document.querySelector(`.jira-ai-reminder-card[data-key="${key}"]`);
          if (!existingCard) {
            showReminderToast(key, data);
          }
        }
      } else {
        // Якщо час у майбутньому (наприклад, відкладено на іншій вкладці) — видаляємо картку
        const existingCard = document.querySelector(`.jira-ai-reminder-card[data-key="${key}"]`);
        if (existingCard) {
          existingCard.remove();
        }
      }
    }

    // 2. Якщо нагадування видалено з бази — прибираємо його картку з усіх вкладок
    document.querySelectorAll('.jira-ai-reminder-card').forEach(card => {
      const cardKey = card.getAttribute('data-key');
      if (cardKey && !reminders[cardKey]) {
        card.remove();
      }
    });
  }

  // Показ виринаючого сповіщення (Toast) для нагадування
  async function showReminderToast(key, data) {
    try {
      let summary = data.summary || '';
      let reporterName = data.reporterName || 'Анонім';
      
      if (!summary || !data.reporterName) {
        try {
          const resp = await fetch(`/rest/api/2/issue/${key}?fields=summary,reporter`);
          if (resp.ok) {
            const issueJson = await resp.json();
            summary = issueJson.fields?.summary || summary;
            reporterName = issueJson.fields?.reporter?.displayName || reporterName;
            data.summary = summary;
            data.reporterName = reporterName;
            cachedSettings.reminders[key] = data;
            await chrome.storage.local.set({ reminders: cachedSettings.reminders });
          }
        } catch (e) {
          // ігноруємо
        }
      }

      const dateStr = new Date(data.time).toLocaleString('uk-UA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

      let container = document.getElementById('jira-ai-reminder-toast-container');
      if (!container) {
        container = document.createElement('div');
        container.id = 'jira-ai-reminder-toast-container';
        container.style.position = 'fixed';
        container.style.top = '70px';
        container.style.right = '24px';
        container.style.zIndex = '99999';
        container.style.display = 'flex';
        container.style.flexDirection = 'column';
        container.style.gap = '12px';
        container.style.maxWidth = '380px';
        container.style.pointerEvents = 'none';
        document.body.appendChild(container);
      }

      const card = document.createElement('div');
      card.className = 'jira-ai-sla-card jira-ai-reminder-card';
      card.setAttribute('data-key', key);
      card.style.pointerEvents = 'auto';
      card.style.zIndex = '99999';
      
      card.innerHTML = `
        <div class="jira-ai-sla-card-header" style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
          <div class="jira-ai-sla-card-title" style="display: flex; align-items: center; gap: 8px; font-size: 13px;">
            <span>⏰</span>
            <a href="/browse/${key}" class="jira-ai-sla-link" target="_blank" style="text-decoration: none;"><strong>${key}</strong></a>
            <span class="jira-ai-sla-time-badge" style="font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 10px;">${dateStr}</span>
          </div>
          <button class="jira-ai-sla-close-btn" title="Закрити на цій вкладці" style="background: none; border: none; font-size: 18px; line-height: 14px; cursor: pointer; padding: 2px 6px; border-radius: 4px;">&times;</button>
        </div>
        <div style="font-size: 11px; font-weight: 700; opacity: 0.8; margin-bottom: 2px;">Заявник: ${escapeHtml(reporterName)}</div>
        <div style="font-size: 12px; font-weight: 600; margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(summary)}">${escapeHtml(summary)}</div>
        <div class="jira-ai-sla-card-body" style="font-size: 12px; line-height: 16px; margin-bottom: 10px; white-space: pre-line; padding: 8px; border-radius: 4px;">
          ${escapeHtml(data.note || 'Час нагадування настав!')}
        </div>
        <div class="jira-ai-sla-card-actions" style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
          <div style="display: flex; gap: 6px; align-items: center;">
            <a href="/browse/${key}" class="aui-button aui-button-compact aui-button-primary jira-ai-sla-open-btn" target="_blank" style="font-size: 11px; height: 24px; line-height: 24px; text-decoration: none;">Перейти</a>
            <button class="aui-button aui-button-compact reminder-done-btn" style="font-size: 11px; height: 24px; cursor: pointer;" title="Позначити виконаним та закрити на всіх вкладках">✔️ Виконано</button>
          </div>
          <div class="jira-ai-sla-snooze-group" style="display: flex; align-items: center; gap: 6px;">
            <select class="jira-ai-sla-snooze-select reminder-snooze-select" style="padding: 3px 6px; font-size: 11px; border-radius: 3px;">
              <option value="5">5 хв</option>
              <option value="10">10 хв</option>
              <option value="15" selected>15 хв</option>
              <option value="30">30 хв</option>
              <option value="60">1 год</option>
              <option value="120">2 год</option>
            </select>
            <button class="aui-button aui-button-compact jira-ai-sla-snooze-btn reminder-snooze-btn" style="font-size: 11px; height: 24px; cursor: pointer;">⏰ Відкласти</button>
          </div>
        </div>
      `;

      // Подія "Закрити" (тільки на цій вкладці)
      card.querySelector('.jira-ai-sla-close-btn').onclick = () => {
        sessionClosedReminders.add(key);
        card.style.opacity = '0';
        card.style.transform = 'translateY(15px)';
        card.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        setTimeout(() => card.remove(), 250);
      };

      // Подія "✔️ Виконано" (закриває та видаляє нагадування на всіх вкладках)
      const doneBtn = card.querySelector('.reminder-done-btn');
      if (doneBtn) {
        doneBtn.onclick = async (e) => {
          e.preventDefault();
          await loadSettings();
          if (cachedSettings.reminders[key]) {
            delete cachedSettings.reminders[key];
            await chrome.storage.local.set({ reminders: cachedSettings.reminders });
          }
          card.style.opacity = '0';
          card.style.transform = 'translateY(15px)';
          card.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
          setTimeout(() => card.remove(), 250);
          checkAndInjectUI();
        };
      }

      // Подія "Відкласти" (Snooze - синхронізує на всіх вкладках)
      card.querySelector('.reminder-snooze-btn').onclick = async (e) => {
        e.preventDefault();
        const selectEl = card.querySelector('.reminder-snooze-select');
        const minutes = Number(selectEl.value) || 15;
        const snoozeMs = minutes * 60 * 1000;

        await loadSettings();
        if (cachedSettings.reminders[key]) {
          cachedSettings.reminders[key].time = Date.now() + snoozeMs;
          sessionClosedReminders.delete(key);
          await chrome.storage.local.set({ reminders: cachedSettings.reminders });
        }

        card.style.opacity = '0';
        card.style.transform = 'translateY(15px)';
        card.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        setTimeout(() => card.remove(), 250);
        checkAndInjectUI();
      };

      container.appendChild(card);
    } catch (err) {
      console.error('[Jira AI Reminders] Помилка при показі Toast:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReminders);
  } else {
    initReminders();
  }

})();
