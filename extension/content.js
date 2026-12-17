// content.js

const JIRA_CONFIG = {
  selectors: {
    summary: '#summary-val',
    description: '#description-val',
    service: '#customfield_10617-val', // Поле "Сервіс"
    dialogFooter: '.aui-dialog2-footer .buttons, .jira-dialog-core .buttons, #issue-workflow-transition .buttons',
    dialogResolution: '#customfield_10632', // Результат обробки
    dialogExecutedWorks: '#customfield_10831', // Виконані роботи
    dialogComment: '#comment', // Коментар
    // Селектор для ключів заявок у таблицях черг
    ticketKeyLink: 'a.issue-link[data-issue-key]',
    // Поля з IP та телефонами
    ipCustomField: '#customfield_10616-val',
    phoneCustomField: '#customfield_10808-val',
    adInfoBox: '#ad-info-content'
  }
};

// --- Секція AI та шаблонів ---
function injectAIButtonIntoDialog() {
  const footer = document.querySelector(JIRA_CONFIG.selectors.dialogFooter);
  if (!footer || document.getElementById('jira-ai-helper-btn')) return;

  // Кнопка ШІ
  const aiBtn = document.createElement('button');
  aiBtn.id = 'jira-ai-helper-btn';
  aiBtn.className = 'aui-button';
  aiBtn.type = 'button';
  aiBtn.innerHTML = '✨ AI Відповідь';
  aiBtn.style.marginLeft = '10px';
  aiBtn.style.backgroundColor = '#deebff';
  aiBtn.style.color = '#0052cc';
  aiBtn.onclick = (e) => { e.preventDefault(); openManualInputModal(); };

  // Нова кнопка Google Sheets
  const sheetsBtn = document.createElement('button');
  sheetsBtn.id = 'jira-sheets-helper-btn';
  sheetsBtn.className = 'aui-button';
  sheetsBtn.type = 'button';
  sheetsBtn.innerHTML = '📚 Готові шаблони';
  sheetsBtn.style.marginLeft = '10px';
  sheetsBtn.style.backgroundColor = '#e3fce1';
  sheetsBtn.style.color = '#006644';
  sheetsBtn.onclick = (e) => { e.preventDefault(); openSheetsModal(); };

  footer.prepend(sheetsBtn);
  footer.prepend(aiBtn);
}

function isExtensionContextValid() {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
}

function safeStorageGet(defaults, callback) {
  if (!isExtensionContextValid()) return;
  try {
    chrome.storage.local.get(defaults, (items) => {
      if (!isExtensionContextValid()) return;
      callback(items);
    });
  } catch (_) {
    // Контекст розширення інвалідовано після оновлення/перезавантаження
  }
}

function injectComplexitySelector() {
  safeStorageGet({ enableComplexity: false }, (items) => {
    if (!items.enableComplexity) {
      const existing = document.getElementById('ai-complexity-selector');
      if (existing) existing.remove();
      return;
    }

    const resolutionField = document.querySelector(JIRA_CONFIG.selectors.dialogResolution);
    if (!resolutionField || document.getElementById('ai-complexity-selector')) return;

    const container = document.createElement('div');
    container.id = 'ai-complexity-selector';
    container.className = 'ai-complexity-container';
    
    const label = document.createElement('span');
    label.className = 'ai-complexity-label';
    label.innerText = 'Рівень складності:';
    container.appendChild(label);

    const levels = [
      { level: '1', title: 'Низька' },
      { level: '2', title: 'Середня' },
      { level: '3', title: 'Висока' }
    ];

    levels.forEach(l => {
      const btn = document.createElement('button');
      btn.className = 'ai-complexity-btn';
      btn.type = 'button';
      btn.innerText = l.level;
      btn.title = l.title;
      btn.dataset.level = l.level;
      
      // Перевіряємо чи вже вибрано цей рівень
      const worksField = document.querySelector(JIRA_CONFIG.selectors.dialogExecutedWorks);
      if (worksField && worksField.value.includes(`[Рівень складності: ${l.level}]`)) {
        btn.classList.add('active');
      }

      btn.onclick = (e) => {
        e.preventDefault();
        setTicketComplexity(l.level);
        
        // Візуальна активація
        container.querySelectorAll('.ai-complexity-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      };
      
      container.appendChild(btn);
    });

    // Вставляємо після поля результату обробки
    resolutionField.parentNode.appendChild(container);
  });
}

function setTicketComplexity(level) {
  const worksField = document.querySelector(JIRA_CONFIG.selectors.dialogExecutedWorks);
  if (!worksField) return;

  const complexityString = `[Рівень складності: ${level}]`;
  let currentValue = worksField.value;

  // Регулярний вираз для пошуку вже існуючої мітки (враховуючи старий формат "Складність" та новий "Рівень складності")
  const complexityRegex = /\n?\s*\[(Рівень складності|Складність): \d\]/g;
  
  if (complexityRegex.test(currentValue)) {
    // Замінюємо існуючу
    currentValue = currentValue.replace(complexityRegex, '');
  }
  
  // Додаємо нову (з нового рядка, якщо поле не порожнє)
  if (currentValue.trim()) {
    worksField.value = currentValue.trim() + '\n' + complexityString;
  } else {
    worksField.value = complexityString;
  }

  // Тригеримо події, щоб Jira побачила зміни
  worksField.dispatchEvent(new Event('change', { bubbles: true }));
  worksField.dispatchEvent(new Event('input', { bubbles: true }));
}

const AI_EVALUATION_EXACT_REGEX = /^\s*\[?Оцінка ШІ:\s*(Справився|Не справився|Суть - справився, Чому передано - не справився)\]?\s*$/;

function getDialogCommentElements() {
  const commentIframe = document.querySelector('iframe[id^="mce_"][id$="_ifr"]');
  const hiddenTextarea = document.querySelector(JIRA_CONFIG.selectors.dialogComment);
  const editorBody = commentIframe?.contentDocument?.getElementById('tinymce') || null;
  return { hiddenTextarea, editorBody };
}

function setDialogCommentText(text) {
  const { hiddenTextarea, editorBody } = getDialogCommentElements();
  const value = text || '';

  const syncTextarea = (val) => {
    if (!hiddenTextarea) return;
    hiddenTextarea.value = val;
    hiddenTextarea.dispatchEvent(new Event('input', { bubbles: true }));
    hiddenTextarea.dispatchEvent(new Event('change', { bubbles: true }));
  };

  if (editorBody && hiddenTextarea) {
    const htmlContent = value ? value.replace(/\n/g, '<br>') : '<br>';
    editorBody.innerHTML = `<p>${htmlContent}</p>`;
    syncTextarea(value);

    if (!editorBody.dataset.aiSyncBound) {
      const onEditorChange = () => {
        const plainText = editorBody.innerText.replace(/\u00a0/g, ' ').trim();
        const isEmpty = plainText === '' || editorBody.innerHTML === '<p><br></p>' || editorBody.innerHTML === '<br>';
        syncTextarea(isEmpty ? '' : editorBody.innerText);
      };
      editorBody.addEventListener('input', onEditorChange);
      editorBody.addEventListener('keyup', onEditorChange);
      editorBody.addEventListener('paste', onEditorChange);
      editorBody.dataset.aiSyncBound = '1';
    }
  } else if (hiddenTextarea) {
    syncTextarea(value);
  }
}

function getDialogIssueKey() {
  const fromUrl = typeof getCurrentOpenedIssueKey === 'function' ? getCurrentOpenedIssueKey() : null;
  if (fromUrl) return fromUrl;

  const keyEl = document.querySelector('#key-val, .aui-dialog2-header-main, .jira-dialog-heading');
  const match = keyEl?.innerText?.match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
  return match ? match[1] : null;
}

async function fetchIssueComments(issueKey) {
  const resp = await fetch(`/rest/api/2/issue/${issueKey}/comment`);
  if (!resp.ok) {
    throw new Error(`Не вдалося отримати коментарі (${resp.status})`);
  }
  const data = await resp.json();
  return data.comments || [];
}

async function deleteJiraComment(issueKey, commentId) {
  const resp = await fetch(`/rest/api/2/issue/${issueKey}/comment/${commentId}`, {
    method: 'DELETE',
    headers: {
      'X-Atlassian-Token': 'no-check'
    }
  });
  if (!resp.ok) {
    throw new Error(`Не вдалося видалити попередній коментар (${resp.status})`);
  }
}

async function createInternalJiraComment(issueKey, bodyText) {
  // Спочатку використовуємо Jira Service Desk API (гарантовано внутрішній коментар: public: false)
  const sdResp = await fetch(`/rest/servicedeskapi/request/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Atlassian-Token': 'no-check'
    },
    body: JSON.stringify({
      body: bodyText,
      public: false
    })
  });

  if (sdResp.ok) return await sdResp.json();

  // Fallback на Jira REST API v2 з властивістю sd.public.comment (internal: true)
  const jiraResp = await fetch(`/rest/api/2/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Atlassian-Token': 'no-check'
    },
    body: JSON.stringify({
      body: bodyText,
      properties: [
        {
          key: 'sd.public.comment',
          value: { internal: true }
        }
      ]
    })
  });

  if (!jiraResp.ok) {
    let errText = '';
    try {
      const errJson = await jiraResp.json();
      errText = (errJson.errorMessages || []).join('; ') || Object.values(errJson.errors || {}).join('; ');
    } catch (_) {}
    throw new Error(errText || `Не вдалося створити внутрішній коментар (${jiraResp.status})`);
  }

  return await jiraResp.json();
}

async function syncAiEvaluationButtonState(container) {
  const issueKey = getDialogIssueKey();
  if (!issueKey) return;

  try {
    const comments = await fetchIssueComments(issueKey);
    const existing = comments.find(c => typeof c.body === 'string' && AI_EVALUATION_EXACT_REGEX.test(c.body));
    if (!existing) return;

    const match = existing.body.match(AI_EVALUATION_EXACT_REGEX);
    const value = match?.[1];
    container.querySelectorAll('.ai-evaluation-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.value === value);
    });
  } catch (e) {
    console.warn('[Jira AI Helper] Не вдалося синхронізувати стан оцінки ШІ:', e);
  }
}

function injectAiEvaluationSelector() {
  safeStorageGet({ enableAiEvaluation: false }, (items) => {
    if (!items.enableAiEvaluation) {
      const existing = document.getElementById('ai-evaluation-selector');
      if (existing) existing.remove();
      return;
    }

    const anchorField = document.querySelector(JIRA_CONFIG.selectors.dialogResolution)
      || document.querySelector(JIRA_CONFIG.selectors.dialogComment);
    if (!anchorField || document.getElementById('ai-evaluation-selector')) return;

    const container = document.createElement('div');
    container.id = 'ai-evaluation-selector';
    container.className = 'ai-evaluation-container';

    const label = document.createElement('span');
    label.className = 'ai-evaluation-label';
    label.innerText = 'Оцінка ШІ:';
    container.appendChild(label);

    const options = [
      { status: 'success', text: '👍 Справився', value: 'Справився', title: 'ШІ справився з роботою' },
      { status: 'partial', text: '⚖️ 50/50', value: 'Суть - справився, Чому передано - не справився', title: 'Суть - справився, Чому передано - не справився' },
      { status: 'fail', text: '👎 Не справився', value: 'Не справився', title: 'ШІ не справився з роботою' }
    ];

    options.forEach(opt => {
      const btn = document.createElement('button');
      btn.className = 'ai-evaluation-btn';
      btn.type = 'button';
      btn.innerText = opt.text;
      btn.title = opt.title;
      btn.dataset.status = opt.status;
      btn.dataset.value = opt.value;
      btn.dataset.defaultText = opt.text;

      btn.onclick = async (e) => {
        e.preventDefault();
        await handleAiEvaluationClick(container, btn, opt.value);
      };

      container.appendChild(btn);
    });

    anchorField.parentNode.appendChild(container);
    syncAiEvaluationButtonState(container);
  });
}

async function handleAiEvaluationClick(container, clickedBtn, statusLabel) {
  const issueKey = getDialogIssueKey();
  if (!issueKey) {
    if (typeof showPageActionToast === 'function') {
      showPageActionToast('Не вдалося визначити ключ заявки для коментаря', 'error');
    }
    return;
  }

  const buttons = Array.from(container.querySelectorAll('.ai-evaluation-btn'));
  buttons.forEach(b => { b.disabled = true; });
  clickedBtn.innerText = '⏳ Збереження...';

  try {
    const evaluationString = `[Оцінка ШІ: ${statusLabel}]`;
    const comments = await fetchIssueComments(issueKey);
    const existingEvalComments = comments.filter(
      c => typeof c.body === 'string' && AI_EVALUATION_EXACT_REGEX.test(c.body)
    );

    const alreadyHasSameOnly = existingEvalComments.length === 1
      && existingEvalComments[0].body.trim() === evaluationString;

    if (!alreadyHasSameOnly) {
      for (const oldComment of existingEvalComments) {
        await deleteJiraComment(issueKey, oldComment.id);
      }
      await createInternalJiraComment(issueKey, evaluationString);
      if (typeof tooltipCache !== 'undefined') {
        tooltipCache.delete(issueKey);
      }
    }

    buttons.forEach(b => b.classList.remove('active'));
    clickedBtn.classList.add('active');

    if (typeof showPageActionToast === 'function') {
      showPageActionToast(`Внутрішній коментар збережено: ${statusLabel}`, 'success');
    }
  } catch (err) {
    console.error('[Jira AI Helper] Помилка збереження оцінки ШІ:', err);
    if (typeof showPageActionToast === 'function') {
      showPageActionToast(err.message || 'Помилка збереження внутрішнього коментаря', 'error');
    }
  } finally {
    buttons.forEach(b => {
      b.disabled = false;
      if (b.dataset.defaultText) b.innerText = b.dataset.defaultText;
    });
  }
}

function getTicketData() {
  const summary = document.querySelector(JIRA_CONFIG.selectors.summary)?.innerText || '';
  let description = document.querySelector(JIRA_CONFIG.selectors.description)?.innerText || '';
  description = cleanJiraMarkup(description);
  const service = document.querySelector(JIRA_CONFIG.selectors.service)?.innerText?.trim() || 'Загальне';
  return { summary, description, service };
}

// Функція очищення тексту від вікі-розмітки Jira та "сміття"
function cleanJiraMarkup(text) {
  if (!text) return '';
  return text
    .replace(/\{color:[^}]*\}/gi, '')     // Видаляє {color:#212121}
    .replace(/\{color\}/gi, '')           // Видаляє {color}
    .replace(/\{[^}]+\}/gi, '')           // Видаляє будь-які інші теги {panel}, {quote}, {code} тощо
    .replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1') // Складні посилання [Text|URL] -> Text
    .replace(/\[\^[^\]]+\]/g, '')         // Вкладення [^file.pdf]
    .replace(/\n{3,}/g, '\n\n')           // Замінює 3+ переноси рядків на два
    .replace(/^\s+|\s+$/g, '')            // trim
    .trim();
}

// --- Секція черг та Tooltip ---
let tooltipCache = new Map();
let tooltipTimeout = null;
let tooltipHideTimeout = null; // Таймер для приховування
let currentTooltip = null;
let isTooltipBusy = false; // Блокує закриття тултіпа під час взяття заявок в роботу
let cachedCurrentUser = null;

function initQueueEnhancements() {
  document.addEventListener('mouseover', (e) => {
    if (isTooltipBusy) return;
    const link = e.target.closest(JIRA_CONFIG.selectors.ticketKeyLink);
    if (!link) return;

    // Скасовуємо приховування, якщо ми повернулися на посилання
    clearTimeout(tooltipHideTimeout);

    const issueKey = link.getAttribute('data-issue-key');
    if (!issueKey) return;

    clearTimeout(tooltipTimeout);
    tooltipTimeout = setTimeout(() => showIssueTooltip(issueKey, e.pageX, e.pageY), 500);
  });

  document.addEventListener('mouseout', (e) => {
    const link = e.target.closest(JIRA_CONFIG.selectors.ticketKeyLink);
    if (link) {
      clearTimeout(tooltipTimeout);
      // Починаємо ховати з невеликою затримкою
      tooltipHideTimeout = setTimeout(hideTooltip, 200);
    }
  });
}

async function showIssueTooltip(key, x, y) {
  if (currentTooltip) currentTooltip.remove();

  currentTooltip = document.createElement('div');
  currentTooltip.className = 'jira-ai-tooltip';
  currentTooltip.style.left = `${x + 15}px`;
  currentTooltip.style.top = `${y + 15}px`;
  
  // Якщо мишка зайшла в тултіп — скасовуємо таймер закриття
  currentTooltip.onmouseenter = () => {
    clearTimeout(tooltipHideTimeout);
  };

  // Коли мишка виходить з тултіпа — запускаємо таймер закриття
  currentTooltip.onmouseleave = () => {
    tooltipHideTimeout = setTimeout(hideTooltip, 200);
  };

  currentTooltip.innerHTML = `<div class="ai-tooltip-header">Завантаження ${key}...</div><div class="ai-tooltip-body"><div class="ai-pulse"></div></div>`;
  document.body.appendChild(currentTooltip);

  try {
    let data;
    if (tooltipCache.has(key)) {
      data = tooltipCache.get(key);
    } else {
      // 1. Отримуємо деталі заявки
      const issueResp = await fetch(`/rest/api/2/issue/${key}?fields=description,reporter,summary,status`);
      const issue = await issueResp.json();
      
      let description = issue.fields.description || 'Опис відсутній';
	  description = cleanJiraMarkup(description);
      const reporter = issue.fields.reporter;
      //const reporterKey = reporter ? (reporter.key || reporter.name) : null;
      const reporterKey = reporter.name;

      // 2. Шукаємо інші заявки цього ж автора
      let otherIssues = [];
      if (reporterKey) {
        const searchJql = `reporter = "${reporterKey}" AND key != ${key} ORDER BY created DESC`;
        const searchResp = await fetch(`/rest/api/2/search?jql=${encodeURIComponent(searchJql)}&maxResults=10&fields=summary,status,created`);
        const searchResult = await searchResp.json();
        otherIssues = searchResult.issues || [];
      }

      data = { summary: issue.fields.summary, description, status: issue.fields.status, otherIssues, reporterName: reporter?.displayName || 'Анонім' };
      tooltipCache.set(key, data);
    }

    renderTooltipContent(data, key);
  } catch (err) {
    currentTooltip.innerHTML = `<div class="ai-tooltip-body" style="color:red;">Помилка завантаження даних</div>`;
  }
}

function escapeTooltipHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isQueueStatus(status) {
  if (!status) return false;
  if (typeof status === 'object' && String(status.id) === '10206') {
    return true;
  }
  const name = (typeof status === 'string' ? status : status.name || '').trim().toLowerCase();
  return name === 'в черзі';
}

async function getCurrentJiraUser() {
  if (cachedCurrentUser) return cachedCurrentUser;
  const resp = await fetch('/rest/api/2/myself');
  if (!resp.ok) {
    throw new Error(`Не вдалося отримати поточного користувача (${resp.status})`);
  }
  cachedCurrentUser = await resp.json();
  return cachedCurrentUser;
}

function findInProgressTransition(transitions) {
  if (!Array.isArray(transitions) || transitions.length === 0) return null;

  const exactKeywords = [
    'взяти в роботу',
    'взяти у роботу',
    'в роботу',
    'у роботу',
    'в роботі',
    'у роботі',
    'start progress',
    'in progress',
    'take in progress',
    'work in progress'
  ];

  for (const kw of exactKeywords) {
    const match = transitions.find(t => {
      const tName = (t.name || '').toLowerCase();
      const toName = (t.to?.name || '').toLowerCase();
      return tName.includes(kw) || toName.includes(kw);
    });
    if (match) return match;
  }

  // Fallback: перехід у категорію "indeterminate" (В роботі), якщо це не очікування/пауза
  return transitions.find(t => {
    const tName = (t.name || '').toLowerCase();
    const toName = (t.to?.name || '').toLowerCase();
    const isIndeterminate = t.to?.statusCategory?.key === 'indeterminate';
    const isHold = tName.includes('очіку') || tName.includes('пауз') || tName.includes('відкла') ||
      toName.includes('очіку') || toName.includes('hold') || toName.includes('wait') || toName.includes('pause');
    return isIndeterminate && !isHold;
  }) || null;
}

async function assignIssueToUser(issueKey, currentUser) {
  const payload = currentUser.name
    ? { name: currentUser.name }
    : (currentUser.accountId ? { accountId: currentUser.accountId } : null);
  if (!payload) return;

  const assignResp = await fetch(`/rest/api/2/issue/${issueKey}/assignee`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Atlassian-Token': 'no-check'
    },
    body: JSON.stringify(payload)
  });

  if (!assignResp.ok) {
    let errText = '';
    try {
      const errJson = await assignResp.json();
      errText = (errJson.errorMessages || []).join('; ') || Object.values(errJson.errors || {}).join('; ');
    } catch (_) {}
    throw new Error(errText || `Не вдалося призначити виконавця (${assignResp.status})`);
  }
}

async function takeIssueInProgress(issueKey) {
  const currentUser = await getCurrentJiraUser();

  const fetchTransitions = async () => {
    const resp = await fetch(`/rest/api/2/issue/${issueKey}/transitions`);
    if (!resp.ok) throw new Error(`Помилка отримання переходів (${resp.status})`);
    const json = await resp.json();
    return json.transitions || [];
  };

  let transitions = await fetchTransitions();
  let targetTransition = findInProgressTransition(transitions);

  // Деякі workflow вимагають, щоб заявка спершу була призначена на виконавця
  if (!targetTransition) {
    await assignIssueToUser(issueKey, currentUser);
    transitions = await fetchTransitions();
    targetTransition = findInProgressTransition(transitions);
  }

  if (!targetTransition) {
    throw new Error('Перехід "В роботу" недоступний');
  }

  const transResp = await fetch(`/rest/api/2/issue/${issueKey}/transitions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Atlassian-Token': 'no-check'
    },
    body: JSON.stringify({ transition: { id: targetTransition.id } })
  });

  if (!transResp.ok) {
    let errText = '';
    try {
      const errJson = await transResp.json();
      errText = (errJson.errorMessages || []).join('; ') || Object.values(errJson.errors || {}).join('; ');
    } catch (_) {}
    throw new Error(errText || `Помилка зміни статусу (${transResp.status})`);
  }

  // Перевіряємо, чи призначився виконавець після переходу; якщо ні — призначаємо на себе
  let updatedStatus = targetTransition.to || { name: 'В роботі', statusCategory: { key: 'indeterminate' } };
  try {
    const checkResp = await fetch(`/rest/api/2/issue/${issueKey}?fields=assignee,status`);
    if (checkResp.ok) {
      const checkJson = await checkResp.json();
      if (checkJson.fields?.status) {
        updatedStatus = checkJson.fields.status;
      }
      const currentAssigneeName = checkJson.fields?.assignee?.name;
      const currentAssigneeAcc = checkJson.fields?.assignee?.accountId;
      const isMe = (currentUser.name && currentAssigneeName === currentUser.name) ||
                   (currentUser.accountId && currentAssigneeAcc === currentUser.accountId);
      if (!isMe) {
        await assignIssueToUser(issueKey, currentUser);
      }
    }
  } catch (e) {
    console.warn(`[Jira AI Helper] Попередження при перевірці виконавця для ${issueKey}:`, e);
  }

  return updatedStatus;
}

function renderTooltipContent(data, key, actionMessage = null) {
  if (!currentTooltip) return;

  const isCurrentInQueue = isQueueStatus(data.status);
  const currentStatusName = data.status?.name || '';
  const currentStatusClass = currentStatusName ? getStatusColorClass(currentStatusName) : '';

  const queueIssuesCount = (isCurrentInQueue ? 1 : 0) +
    data.otherIssues.filter(issue => isQueueStatus(issue.fields.status)).length;

  const otherTicketsHtml = data.otherIssues.length > 0 
    ? data.otherIssues.map(issue => {
        const status = issue.fields.status.name;
        const colorClass = getStatusColorClass(status);
        const date = new Date(issue.fields.created).toLocaleDateString('uk-UA');
        const canTake = isQueueStatus(issue.fields.status);
        const checkboxHtml = canTake
          ? `<input type="checkbox" class="ai-tooltip-ticket-checkbox" data-issue-key="${issue.key}" title="Вибрати для взяття в роботу">`
          : `<span class="ai-tooltip-checkbox-placeholder"></span>`;
        return `
          <div class="ai-tooltip-ticket-item">
            <label class="ai-tooltip-ticket-main">
              ${checkboxHtml}
              <span class="ai-tooltip-ticket-text" title="${escapeTooltipHtml(issue.fields.summary)}">
                <a href="/browse/${issue.key}" target="_blank"><strong>${issue.key}</strong></a>: ${escapeTooltipHtml(issue.fields.summary)}
              </span>
            </label>
            <span class="ai-tooltip-status ${colorClass}">${escapeTooltipHtml(status)}</span>
            <span class="ai-tooltip-ticket-date">${date}</span>
          </div>`;
      }).join('')
    : '<div style="font-size:11px; color:#888;">Інших заявок не знайдено</div>';

  const currentCheckboxHtml = isCurrentInQueue
    ? `<input type="checkbox" class="ai-tooltip-ticket-checkbox" data-issue-key="${key}" title="Вибрати поточну заявку для взяття в роботу">`
    : '';
  const currentStatusBadgeHtml = currentStatusName
    ? `<span class="ai-tooltip-status ${currentStatusClass}" style="margin-left:auto; flex-shrink:0;">${escapeTooltipHtml(currentStatusName)}</span>`
    : '';

  const footerHtml = queueIssuesCount > 0 ? `
    <div class="ai-tooltip-footer">
      <div class="ai-tooltip-footer-controls">
        ${queueIssuesCount > 1 ? `
          <label class="ai-tooltip-select-all">
            <input type="checkbox" id="ai-tooltip-select-all-cb">
            <span>Всі в черзі (${queueIssuesCount})</span>
          </label>
        ` : '<span></span>'}
        <button type="button" id="ai-tooltip-take-btn" class="ai-tooltip-take-btn" disabled>
          Взяти в роботу (0)
        </button>
      </div>
      <div id="ai-tooltip-action-status" class="ai-tooltip-action-status" style="${actionMessage ? '' : 'display:none;'}">
        ${actionMessage ? escapeTooltipHtml(actionMessage.text) : ''}
      </div>
    </div>
  ` : (actionMessage ? `
    <div class="ai-tooltip-footer">
      <div id="ai-tooltip-action-status" class="ai-tooltip-action-status ${actionMessage.isError ? 'is-error' : 'is-success'}">
        ${escapeTooltipHtml(actionMessage.text)}
      </div>
    </div>
  ` : '');

  currentTooltip.innerHTML = `
    <div class="ai-tooltip-header">
      <label class="ai-tooltip-header-main">
        ${currentCheckboxHtml}
        <span class="ai-tooltip-header-title">${key}: ${escapeTooltipHtml(data.summary)}</span>
      </label>
      ${currentStatusBadgeHtml}
    </div>
    <div class="ai-tooltip-body">
      <span class="ai-tooltip-label">Опис проблеми:</span>
      <div class="ai-tooltip-description">${escapeTooltipHtml(data.description)}</div>
      
      <span class="ai-tooltip-label">Інші заявки від ${escapeTooltipHtml(data.reporterName)}:</span>
      <div class="ai-tooltip-other-tickets">
        ${otherTicketsHtml}
      </div>
    </div>
    ${footerHtml}
  `;

  if (actionMessage) {
    const statusEl = currentTooltip.querySelector('#ai-tooltip-action-status');
    if (statusEl) {
      statusEl.classList.toggle('is-error', Boolean(actionMessage.isError));
      statusEl.classList.toggle('is-success', !actionMessage.isError);
    }
  }

  // Навішуємо обробники для вибору та взяття в роботу
  const checkboxes = Array.from(currentTooltip.querySelectorAll('.ai-tooltip-ticket-checkbox'));
  const selectAllCb = currentTooltip.querySelector('#ai-tooltip-select-all-cb');
  const takeBtn = currentTooltip.querySelector('#ai-tooltip-take-btn');
  const statusEl = currentTooltip.querySelector('#ai-tooltip-action-status');

  const updateSelectionState = () => {
    const selectedCount = checkboxes.filter(cb => cb.checked).length;
    if (takeBtn) {
      takeBtn.disabled = selectedCount === 0 || isTooltipBusy;
      takeBtn.textContent = `Взяти в роботу (${selectedCount})`;
    }
    if (selectAllCb) {
      selectAllCb.checked = checkboxes.length > 0 && selectedCount === checkboxes.length;
      selectAllCb.indeterminate = selectedCount > 0 && selectedCount < checkboxes.length;
    }
  };

  checkboxes.forEach(cb => {
    cb.addEventListener('change', updateSelectionState);
  });

  if (selectAllCb) {
    selectAllCb.addEventListener('change', () => {
      checkboxes.forEach(cb => { cb.checked = selectAllCb.checked; });
      updateSelectionState();
    });
  }

  if (takeBtn) {
    takeBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const selectedKeys = checkboxes.filter(cb => cb.checked).map(cb => cb.dataset.issueKey);
      if (selectedKeys.length === 0 || isTooltipBusy) return;

      isTooltipBusy = true;
      clearTimeout(tooltipHideTimeout);
      checkboxes.forEach(cb => { cb.disabled = true; });
      if (selectAllCb) selectAllCb.disabled = true;
      takeBtn.disabled = true;
      takeBtn.textContent = '⏳ Беремо в роботу...';
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.className = 'ai-tooltip-action-status';
        statusEl.textContent = `Обробка 0/${selectedKeys.length}...`;
      }

      let successCount = 0;
      const errors = [];

      for (let i = 0; i < selectedKeys.length; i++) {
        const targetKey = selectedKeys[i];
        if (statusEl) {
          statusEl.textContent = `Взяття в роботу ${targetKey} (${i + 1}/${selectedKeys.length})...`;
        }
        try {
          const newStatus = await takeIssueInProgress(targetKey);
          successCount++;

          // Оновлюємо статус у локальних даних тултіпа
          if (targetKey === key) {
            data.status = newStatus;
          }
          const foundOther = data.otherIssues.find(it => it.key === targetKey);
          if (foundOther) {
            foundOther.fields.status = newStatus;
          }
          tooltipCache.delete(targetKey);
        } catch (err) {
          errors.push(`${targetKey}: ${err.message || 'помилка'}`);
        }
      }

      tooltipCache.delete(key);
      isTooltipBusy = false;

      let msg;
      if (errors.length === 0) {
        msg = { text: `✅ Взято в роботу: ${successCount}`, isError: false };
      } else if (successCount > 0) {
        msg = { text: `⚠️ Взято: ${successCount}. Помилки: ${errors.join('; ')}`, isError: true };
      } else {
        msg = { text: `❌ ${errors.join('; ')}`, isError: true };
      }

      renderTooltipContent(data, key, msg);
    });
  }
  
  // Коригуємо позицію, щоб не виходило за межі екрану
  const rect = currentTooltip.getBoundingClientRect();
  if (rect.right > window.innerWidth) {
    currentTooltip.style.left = `${window.innerWidth - rect.width - 20}px`;
  }
  if (rect.bottom > window.innerHeight) {
    currentTooltip.style.top = `${window.innerHeight - rect.height - 20}px`;
  }
}

function getStatusColorClass(status) {
  const s = status.toLowerCase();
  if (s.includes('вирішена') || s.includes('закрита') || s.includes('опрацьована') || s.includes('done') || s.includes('closed')) return 'status-green';
  if (s.includes('роботі') || s.includes('progress')) return 'status-blue';
  return 'status-yellow';
}

function hideTooltip() {
  if (isTooltipBusy) return;
  if (currentTooltip) {
    currentTooltip.remove();
    currentTooltip = null;
  }
}

// --- Існуюча логіка автоматизації ---
async function getHistory(service) {
  const data = await chrome.storage.local.get('notesHistory');
  const history = data.notesHistory || {};
  return history[service] || [];
}

async function saveToHistory(service, note) {
  if (!note || note.trim().length < 5) return;
  const data = await chrome.storage.local.get('notesHistory');
  const history = data.notesHistory || {};
  if (!history[service]) history[service] = [];
  
  // Додаємо в початок, видаляємо дублікати
  history[service] = [note, ...history[service].filter(n => n !== note)].slice(0, 20);
  await chrome.storage.local.set({ notesHistory: history });
}

async function removeFromHistory(service, note) {
  const data = await chrome.storage.local.get('notesHistory');
  const history = data.notesHistory || {};
  if (history[service]) {
    history[service] = history[service].filter(n => n !== note);
    await chrome.storage.local.set({ notesHistory: history });
  }
}

async function openManualInputModal() {
  const ticketData = getTicketData();
  let history = await getHistory(ticketData.service);
  
  const modal = document.createElement('div');
  modal.id = 'ai-helper-modal';
  // ... (HTML залишається без змін до моменту рендерингу історії)
  modal.innerHTML = `
    <div class="ai-modal-wrapper" id="ai-modal-wrapper">
      <div class="ai-modal-main">
        <button class="ai-toggle-history-btn" id="ai-history-toggle">Шаблони (H)</button>
        <div class="ai-main-header">
          <h3>✨ AI Помічник</h3>
          <div style="margin-top: 4px;">
            <span class="ai-service-tag">${ticketData.service}</span>
          </div>
        </div>
        <div class="ai-main-content">
          <label>Що було зроблено для вирішення?</label>
          <textarea id="ai-manual-notes" placeholder="Опишіть технічну суть (напр: оновив ПЗ, скинув налаштування)..."></textarea>
        </div>
        <div class="ai-modal-buttons">
          <div id="ai-loading" style="display:none;">
            <div class="ai-pulse"></div>
            <span id="ai-status-log">Обробка...</span>
          </div>
          <button id="ai-generate-btn" class="aui-button aui-button-primary">🚀 Згенерувати</button>
          <button id="ai-cancel-btn" class="aui-button aui-button-link">Скасувати</button>
        </div>
      </div>
      <div class="ai-modal-sidebar collapsed" id="ai-sidebar">
        <div class="ai-history-header">
          <label>Ваші шаблони</label>
          <input type="text" class="ai-history-search" id="ai-search-input" placeholder="Пошук у минулих рішеннях...">
        </div>
        <div class="ai-history-list" id="ai-history-list"></div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  const textarea = document.getElementById('ai-manual-notes');
  const sidebar = document.getElementById('ai-sidebar');
  const historyList = document.getElementById('ai-history-list');
  const searchInput = document.getElementById('ai-search-input');

  textarea.focus();

  // Логіка відображення історії з підтримкою видалення
  const renderHistory = (filter = '') => {
    const filtered = history.filter(h => h.toLowerCase().includes(filter.toLowerCase()));
    historyList.innerHTML = filtered.length 
      ? filtered.map(h => `
          <div class="ai-history-item" title="Натисніть щоб вставити">
            ${h}
            <div class="ai-history-item-delete" title="Видалити цей шаблон" data-note="${h.replace(/"/g, '&quot;')}">×</div>
          </div>`).join('')
      : `<div style="padding: 20px; font-size: 11px; color: #888; text-align: center;">Нічого не знайдено</div>`;
    
    // Клік по всьому елементу - вставка тексту
    historyList.querySelectorAll('.ai-history-item').forEach(item => {
      item.onclick = (e) => {
        if (e.target.classList.contains('ai-history-item-delete')) return;
        textarea.value = item.innerText.replace(/×$/, '').trim();
        textarea.focus();
      };
    });

    // Клік по хрестику - видалення
    historyList.querySelectorAll('.ai-history-item-delete').forEach(delBtn => {
      delBtn.onclick = async (e) => {
        e.stopPropagation();
        const noteToRemove = delBtn.getAttribute('data-note');
        if (confirm('Видалити цей шаблон з історії?')) {
          await removeFromHistory(ticketData.service, noteToRemove);
          history = await getHistory(ticketData.service); // Оновлюємо локальний список
          renderHistory(searchInput.value); // Перемальовуємо
        }
      };
    });
  };

  renderHistory();

  // Пошук
  searchInput.oninput = (e) => renderHistory(e.target.value);

  // Перемикання сайдбару
  document.getElementById('ai-history-toggle').onclick = () => {
    sidebar.classList.toggle('collapsed');
  };

  document.getElementById('ai-cancel-btn').onclick = () => modal.remove();
  
  document.getElementById('ai-generate-btn').onclick = async () => {
    const manualNotes = textarea.value;
    const loadingEl = document.getElementById('ai-loading');
    const statusLog = document.getElementById('ai-status-log');
    
    loadingEl.style.display = 'block';
    document.getElementById('ai-generate-btn').disabled = true;
    
    try {
      await processAIGeneration(ticketData, manualNotes, (msg) => { statusLog.innerText = msg; });
      await saveToHistory(ticketData.service, manualNotes);
      modal.remove();
    } catch (err) {
      alert('Помилка: ' + err.message);
      loadingEl.style.display = 'none';
      document.getElementById('ai-generate-btn').disabled = false;
    }
  };
}

async function processAIGeneration(ticketData, manualNotes, onProgress) {
  const storage = await chrome.storage.local.get(['geminiApiKey', 'userPrompt']);
  const apiKey = storage.geminiApiKey;
  const basePrompt = storage.userPrompt || window.DEFAULT_PROMPT;

  if (!apiKey) throw new Error('API Key не знайдено!');

  const userModels = [ 
		'gemini-3.6-flash', 
		'gemini-3.5-flash', 
        'gemini-flash-latest',
		'gemini-3.5-flash-lite',
		'gemini-3.1-flash-lite',
		'gemini-2.5-flash', 
        'gemini-2.5-flash-lite',
        'gemma-4-31b-it',
        'gemma-3-27b-it'
  ];

  const filledPrompt = basePrompt
    .replace(/{{summary}}/g, ticketData.summary)
    .replace(/{{description}}/g, ticketData.description)
    .replace(/{{manualNotes}}/g, manualNotes || 'Проблема усунена, все працює коректно.');

  const finalPrompt = `${filledPrompt}\n\nНАДАЙ ВІДПОВІДЬ ВИКЛЮЧНО У ФОРМАТІ JSON:\n{\n  "executedWorks": "...",\n  "userComment": "..."\n}`;

  let lastError = null;
  for (const model of userModels) {
    try {
      if (onProgress) onProgress(`(${model})`);
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: finalPrompt }] }] })
      });

      const data = await response.json();
      if (data.error) { 
        lastError = `API Error (${model}): ${data.error.message}`;
        continue; 
      }
      
      if (!data.candidates || !data.candidates[0]?.content?.parts?.[0]?.text) {
        lastError = `Empty response from ${model}`;
        continue;
      }

      let text = data.candidates[0].content.parts[0].text;
      
      // 1. Покращене очищення: шукаємо першу { та останню }
      const startJson = text.indexOf('{');
      const endJson = text.lastIndexOf('}');
      
      if (startJson === -1 || endJson === -1) {
        lastError = `Invalid format from ${model} (no JSON object found)`;
        continue;
      }
      
      const cleanJson = text.substring(startJson, endJson + 1);
      
      try {
        const result = JSON.parse(cleanJson);
        
        // 2. Валідація полів
        if (typeof result.executedWorks !== 'string' || typeof result.userComment !== 'string') {
          throw new Error('Missing required fields in JSON');
        }
        
        fillJiraFields(result);
        return; // Успіх!
      } catch (parseError) {
        lastError = `JSON Parse/Validation Error (${model}): ${parseError.message}`;
        console.error(`AI Helper: ${lastError}`, cleanJson);
        continue;
      }

    } catch (e) { 
      lastError = `Network/Unexpected Error (${model}): ${e.message}`; 
    }
  }
  throw new Error(lastError);
}

function fillJiraFields(data) {
  const worksField = document.querySelector(JIRA_CONFIG.selectors.dialogExecutedWorks);
  const resolutionField = document.querySelector(JIRA_CONFIG.selectors.dialogResolution);
  
  if (worksField) {
    // Зберігаємо складність, якщо вона вже була вибрана (підтримуємо обидва формати для перехідного періоду)
    const complexityRegex = /\[(Рівень складності|Складність): \d\]/g;
    const existingComplexity = worksField.value.match(complexityRegex);
    
    let newWorks = data.executedWorks;
    if (existingComplexity) {
      newWorks = newWorks.trim() + '\n' + existingComplexity[0];
    }
    
    worksField.value = newWorks;
    worksField.dispatchEvent(new Event('change', { bubbles: true }));
    worksField.dispatchEvent(new Event('input', { bubbles: true }));
  }

  if (resolutionField) {
    if (data.resolutionCode) {
      // Використовуємо код, переданий із шаблонів
      resolutionField.value = data.resolutionCode;
    } else {
      // Автоматично визначаємо результат для ШІ: Консультація (10310) або Вирішена (10309)
      const isConsultation = data.executedWorks.toLowerCase().includes('консультац');
      resolutionField.value = isConsultation ? '10310' : '10309';
    }
    resolutionField.dispatchEvent(new Event('change', { bubbles: true }));
  }

  setDialogCommentText(data.userComment || '');
}

function getCurrentOpenedIssueKey() {
  const match = window.location.href.match(/\/([A-Z0-9]+-\d+)(?:\/|$|\?|\#)/i) || window.location.href.match(/([A-Z0-9]+-\d+)/i);
  return match ? match[1] : null;
}

function showPageActionToast(message, type = 'info') {
  const existing = document.getElementById('jira-ai-action-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'jira-ai-action-toast';
  toast.className = `jira-ai-action-toast jira-ai-action-toast-${type}`;
  toast.innerHTML = `
    <span class="jira-ai-action-toast-text">${escapeTooltipHtml(message)}</span>
    <button type="button" class="jira-ai-action-toast-close" title="Закрити">✕</button>
  `;

  document.body.appendChild(toast);

  const removeToast = () => {
    if (toast.parentNode) toast.remove();
  };

  toast.querySelector('.jira-ai-action-toast-close').onclick = removeToast;
  setTimeout(removeToast, 6000);
}

let isBulkTakeBusy = false;
let enableTakeInProgressBtnSetting = true;
let enableBulkReturnL1BtnSetting = false;
let serviceValidationSettings = {
  enableServiceValidation: false,
  allowedServices: []
};

function parseAllowedServicesList(rawValue) {
  if (Array.isArray(rawValue)) {
    return rawValue.map(s => String(s).trim()).filter(Boolean);
  }
  if (typeof rawValue === 'string') {
    return rawValue.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  }
  return [];
}

function normalizeServiceText(text) {
  return (text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function getTicketServiceValidationState() {
  if (!serviceValidationSettings.enableServiceValidation) {
    return { hasField: false, isValid: true, rawService: '' };
  }

  const serviceEl = document.querySelector(JIRA_CONFIG.selectors.service);
  if (!serviceEl) {
    return { hasField: false, isValid: true, rawService: '' };
  }

  const rawService = serviceEl.innerText.replace(/\s+/g, ' ').trim();
  const serviceItems = serviceEl.innerText
    .split(/\r?\n+/)
    .map(s => normalizeServiceText(s))
    .filter(Boolean);

  if (serviceItems.length === 0) {
    return { hasField: true, isValid: false, rawService: '', serviceEl };
  }

  const allowedSet = new Set(serviceValidationSettings.allowedServices.map(normalizeServiceText));
  const isValid = serviceItems.every(item => allowedSet.has(item));

  return { hasField: true, isValid, rawService, serviceEl };
}

function isClosingTransitionDialog(dialogRoot) {
  if (!dialogRoot) return false;
  if (
    dialogRoot.querySelector(JIRA_CONFIG.selectors.dialogResolution) ||
    dialogRoot.querySelector(JIRA_CONFIG.selectors.dialogExecutedWorks)
  ) {
    return true;
  }

  const headingText = dialogRoot.querySelector('.jira-dialog-heading, .aui-dialog2-header-main')?.innerText || '';
  const submitBtn = dialogRoot.querySelector('#issue-workflow-transition-submit, button[type="submit"], input[type="submit"]');
  const submitText = submitBtn ? (submitBtn.value || submitBtn.innerText || '') : '';
  return /(опрацьован|закрит|вирішен|resolve|close)/i.test(`${headingText} ${submitText}`);
}

function unblockDialogClosing(dialogRoot) {
  const existingBlocker = document.getElementById('jira-ai-dialog-service-blocker');
  if (existingBlocker) existingBlocker.remove();

  if (!dialogRoot) return;
  const blockedBtns = dialogRoot.querySelectorAll('[data-ai-service-blocked="1"]');
  blockedBtns.forEach(btn => {
    btn.disabled = false;
    btn.classList.remove('jira-ai-submit-blocked');
    if (btn.dataset.aiOriginalTitle !== undefined) {
      btn.title = btn.dataset.aiOriginalTitle;
      delete btn.dataset.aiOriginalTitle;
    } else {
      btn.removeAttribute('title');
    }
    delete btn.dataset.aiServiceBlocked;
  });
}

function validateTicketServiceAndClosing() {
  const state = getTicketServiceValidationState();

  if (!state.hasField || state.isValid) {
    if (state.serviceEl) {
      state.serviceEl.classList.remove('jira-ai-invalid-service');
    } else {
      document.querySelectorAll('.jira-ai-invalid-service').forEach(el => el.classList.remove('jira-ai-invalid-service'));
    }
    const existingWarn = document.getElementById('jira-ai-service-warning');
    if (existingWarn) existingWarn.remove();

    const footer = document.querySelector(JIRA_CONFIG.selectors.dialogFooter);
    const dialogRoot = footer?.closest('.jira-dialog, .aui-dialog2, #issue-workflow-transition') || footer?.parentElement;
    unblockDialogClosing(dialogRoot);
    return;
  }

  // Підсвічуємо невалідний сервіс на сторінці заявки
  state.serviceEl.classList.add('jira-ai-invalid-service');
  let warnEl = document.getElementById('jira-ai-service-warning');
  if (!warnEl) {
    warnEl = document.createElement('div');
    warnEl.id = 'jira-ai-service-warning';
    warnEl.className = 'jira-ai-service-warning';
    warnEl.innerText = '⚠️ Сервіс не відповідає переліку. Змініть сервіс або поверніть заявку на 1-шу лінію (закриття заблоковано).';
    state.serviceEl.insertAdjacentElement('afterend', warnEl);
  }

  // Перевіряємо відкритий діалог закриття заявки
  const footer = document.querySelector(JIRA_CONFIG.selectors.dialogFooter);
  if (!footer) return;
  const dialogRoot = footer.closest('.jira-dialog, .aui-dialog2, #issue-workflow-transition') || footer.parentElement;
  if (!isClosingTransitionDialog(dialogRoot)) {
    unblockDialogClosing(dialogRoot);
    return;
  }

  const submitBtn = footer.querySelector('#issue-workflow-transition-submit, button[type="submit"], input[type="submit"]');
  if (submitBtn && submitBtn.dataset.aiServiceBlocked !== '1') {
    submitBtn.dataset.aiOriginalTitle = submitBtn.title || '';
    submitBtn.dataset.aiServiceBlocked = '1';
    submitBtn.disabled = true;
    submitBtn.classList.add('jira-ai-submit-blocked');
    submitBtn.title = 'Закриття заблоковано: сервіс не відповідає переліку';
  }

  const form = dialogRoot?.querySelector('form#issue-workflow-transition, form');
  if (form && form.dataset.aiServiceSubmitGuarded !== '1') {
    form.dataset.aiServiceSubmitGuarded = '1';
    form.addEventListener('submit', (e) => {
      const latest = getTicketServiceValidationState();
      if (latest.hasField && !latest.isValid && isClosingTransitionDialog(dialogRoot)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  let blockerEl = document.getElementById('jira-ai-dialog-service-blocker');
  const blockerText = `⛔ Закриття заблоковано! Сервіс «${state.rawService || 'не вказано'}» не входить до переліку доступних. Змініть сервіс або поверніть заявку на 1-шу лінію.`;
  if (!blockerEl) {
    blockerEl = document.createElement('div');
    blockerEl.id = 'jira-ai-dialog-service-blocker';
    blockerEl.className = 'jira-ai-dialog-service-blocker';
    const dialogBody = dialogRoot?.querySelector('.form-body, .aui-dialog2-content, .jira-dialog-content');
    if (dialogBody) {
      dialogBody.prepend(blockerEl);
    } else {
      const footerContainer = footer.closest('.aui-dialog2-footer, .buttons-container, .form-footer') || footer;
      footerContainer.parentNode.insertBefore(blockerEl, footerContainer);
    }
  }
  if (blockerEl.innerText !== blockerText) {
    blockerEl.innerText = blockerText;
  }
}

safeStorageGet({
  enableTakeInProgressBtn: true,
  enableBulkReturnL1Btn: false,
  enableServiceValidation: false,
  cachedAllowedServices: null
}, (items) => {
  enableTakeInProgressBtnSetting = items.enableTakeInProgressBtn !== false;
  enableBulkReturnL1BtnSetting = Boolean(items.enableBulkReturnL1Btn);
  serviceValidationSettings = {
    enableServiceValidation: Boolean(items.enableServiceValidation),
    allowedServices: parseAllowedServicesList(items.cachedAllowedServices)
  };
  injectTakeReporterIssuesButtons();
  injectBulkReturnL1HeaderButton();
  injectBulkPriorityControls();
  validateTicketServiceAndClosing();
});

if (isExtensionContextValid() && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (!isExtensionContextValid() || areaName !== 'local') return;
    if (changes.enableTakeInProgressBtn) {
      enableTakeInProgressBtnSetting = changes.enableTakeInProgressBtn.newValue !== false;
      injectTakeReporterIssuesButtons();
    }
    if (changes.enableBulkReturnL1Btn) {
      enableBulkReturnL1BtnSetting = Boolean(changes.enableBulkReturnL1Btn.newValue);
      injectBulkReturnL1HeaderButton();
    }
    if (changes.enableServiceValidation || changes.cachedAllowedServices) {
      if (changes.enableServiceValidation) {
        serviceValidationSettings.enableServiceValidation = Boolean(changes.enableServiceValidation.newValue);
      }
      if (changes.cachedAllowedServices) {
        serviceValidationSettings.allowedServices = parseAllowedServicesList(changes.cachedAllowedServices.newValue);
      }
      validateTicketServiceAndClosing();
    }
  });
}

function isSlaNotBreached(slaField) {
  if (!slaField) return false;
  const ongoing = slaField.ongoingCycle || slaField.goalView;
  if (ongoing) {
    if (ongoing.breached === true || ongoing.failed === true) return false;
    if (ongoing.remainingTime && typeof ongoing.remainingTime.millis === 'number') {
      return ongoing.remainingTime.millis > 0;
    }
    if (ongoing.breachTime && typeof ongoing.breachTime.epochMillis === 'number') {
      return ongoing.breachTime.epochMillis > Date.now();
    }
    return ongoing.breached === false;
  }

  if (Array.isArray(slaField.completedCycles) && slaField.completedCycles.length > 0) {
    const lastCycle = slaField.completedCycles[slaField.completedCycles.length - 1];
    return lastCycle?.breached === false;
  }

  return false;
}

async function findReporterQueueIssues(issueKey, range) {
  const issueResp = await fetch(`/rest/api/2/issue/${issueKey}?fields=reporter`);
  if (!issueResp.ok) throw new Error(`Помилка отримання даних заявки (${issueResp.status})`);
  const issueData = await issueResp.json();
  const reporter = issueData.fields?.reporter;
  const reporterKey = reporter?.name || reporter?.key;
  const reporterName = reporter?.displayName || reporterKey || 'заявника';

  if (!reporterKey) {
    throw new Error('Не вдалося визначити заявника.');
  }

  let jql;
  let fields = 'summary,status,created';
  let periodLabel;

  if (range === 'sla') {
    jql = `project = "SD" AND reporter = "${reporterKey}" AND status = 10206 AND resolution is EMPTY ORDER BY created DESC`;
    fields = 'summary,status,created,customfield_10641';
    periodLabel = 'з не простроченим SLA';
  } else if (range === 'today') {
    jql = `project = "SD" AND reporter = "${reporterKey}" AND status = 10206 AND created >= startOfDay() ORDER BY created DESC`;
    periodLabel = 'за сьогодні';
  } else {
    jql = `project = "SD" AND reporter = "${reporterKey}" AND status = 10206 AND created >= -7d ORDER BY created DESC`;
    periodLabel = 'за 7 днів';
  }

  const searchResp = await fetch(`/rest/api/2/search?jql=${encodeURIComponent(jql)}&maxResults=100&fields=${fields}`);
  if (!searchResp.ok) throw new Error(`Помилка пошуку заявок (${searchResp.status})`);

  const searchData = await searchResp.json();
  const allIssues = searchData.issues || [];
  const queueIssues = allIssues.filter(it => {
    if (!isQueueStatus(it.fields?.status)) return false;
    if (range === 'sla') {
      return isSlaNotBreached(it.fields?.customfield_10641);
    }
    return true;
  });

  return { reporterName, periodLabel, queueIssues };
}

async function handleTakeReporterIssues(range, triggerBtn) {
  if (isBulkTakeBusy) return;
  const issueKey = getCurrentOpenedIssueKey();
  if (!issueKey) {
    showPageActionToast('Не вдалося визначити ключ поточної заявки.', 'error');
    return;
  }

  const dropdownBtn = document.getElementById('jira-ai-take-dropdown-btn');
  const assignBtn = document.getElementById('jira-ai-assign-bulk-btn');
  const originalText = triggerBtn.innerHTML;

  const setButtonsBusy = (busy) => {
    isBulkTakeBusy = busy;
    [dropdownBtn, assignBtn].forEach(b => {
      if (!b) return;
      b.style.pointerEvents = busy ? 'none' : '';
      b.style.opacity = busy ? '0.65' : '';
    });
  };

  setButtonsBusy(true);
  triggerBtn.innerHTML = '⏳ Пошук...';

  try {
    const { reporterName, periodLabel, queueIssues } = await findReporterQueueIssues(issueKey, range);

    if (queueIssues.length === 0) {
      showPageActionToast(`Немає заявок від ${reporterName} у черзі SD (${periodLabel}).`, 'info');
      return;
    }

    let successCount = 0;
    const errors = [];

    for (let i = 0; i < queueIssues.length; i++) {
      const targetKey = queueIssues[i].key;
      triggerBtn.innerHTML = `⏳ ${i + 1}/${queueIssues.length}...`;
      try {
        await takeIssueInProgress(targetKey);
        successCount++;
        tooltipCache.delete(targetKey);
      } catch (err) {
        errors.push(`${targetKey}: ${err.message || 'помилка'}`);
      }
    }

    tooltipCache.delete(issueKey);

    if (errors.length === 0) {
      showPageActionToast(`✅ Взято в роботу ${successCount} заявок (${reporterName}, ${periodLabel}).`, 'success');
    } else if (successCount > 0) {
      showPageActionToast(`⚠️ Взято: ${successCount}. Помилки: ${errors.join('; ')}`, 'error');
    } else {
      showPageActionToast(`❌ Не вдалося взяти заявки: ${errors.join('; ')}`, 'error');
    }
  } catch (err) {
    showPageActionToast(`❌ ${err.message || 'Помилка виконання'}`, 'error');
  } finally {
    triggerBtn.innerHTML = originalText;
    setButtonsBusy(false);
  }
}

async function fetchAssignableUsers(issueKey) {
  const resp = await fetch(`/rest/scriptrunner/latest/custom/getAssignableUsers?issueKey=${encodeURIComponent(issueKey)}`);
  if (!resp.ok) {
    throw new Error(`Не вдалося завантажити список співробітників (${resp.status})`);
  }
  const data = await resp.json();
  const rawList = Array.isArray(data)
    ? data
    : (data?.users || data?.items || data?.results || data?.data || []);

  if (!Array.isArray(rawList)) return [];

  return rawList
    .map(u => {
      if (typeof u === 'string') {
        return { name: u, displayName: u, active: true };
      }
      const name = u.name || u.username || u.value || u.userKey || u.key || '';
      const accountId = u.accountId || '';
      const displayName = u.displayName || u.label || u.text || u.fullName || u.title || name;
      return {
        name,
        accountId,
        displayName,
        emailAddress: u.emailAddress || '',
        active: u.active !== false
      };
    })
    .filter(u => u.active && (u.name || u.accountId));
}

async function openAssignReporterIssuesModal() {
  const issueKey = getCurrentOpenedIssueKey();
  if (!issueKey) {
    showPageActionToast('Не вдалося визначити ключ поточної заявки.', 'error');
    return;
  }
  if (document.getElementById('jira-ai-assign-modal')) return;

  const overlay = document.createElement('div');
  overlay.id = 'jira-ai-assign-modal';
  overlay.className = 'jira-ai-whats-new-overlay';
  overlay.innerHTML = `
    <div class="jira-ai-whats-new-modal jira-ai-assign-modal-box" role="dialog" aria-modal="true">
      <div class="jira-ai-whats-new-header">
        <h3>👤 Призначити заявки заявника (SD)</h3>
      </div>
      <div class="jira-ai-whats-new-body">
        <div class="jira-ai-assign-section">
          <span class="jira-ai-assign-label">1. Умова вибору заявок у черзі:</span>
          <div class="jira-ai-assign-radios">
            <label class="jira-ai-assign-radio-item">
              <input type="radio" name="jira-ai-assign-range" value="today" checked>
              <span>За сьогодні</span>
            </label>
            <label class="jira-ai-assign-radio-item">
              <input type="radio" name="jira-ai-assign-range" value="7d">
              <span>За останні 7 днів</span>
            </label>
            <label class="jira-ai-assign-radio-item">
              <input type="radio" name="jira-ai-assign-range" value="sla">
              <span>З не простроченим SLA</span>
            </label>
          </div>
          <div id="jira-ai-assign-preview" class="jira-ai-assign-preview">⏳ Підрахунок заявок...</div>
        </div>

        <div class="jira-ai-assign-section">
          <label class="jira-ai-assign-label" for="jira-ai-assign-user-search">2. Оберіть співробітника (виконавця):</label>
          <input type="text" id="jira-ai-assign-user-search" class="jira-ai-assign-input" placeholder="Пошук за ПІБ або логіном...">
          <select id="jira-ai-assign-user-select" class="jira-ai-assign-select" size="7">
            <option value="" disabled>Завантаження списку співробітників...</option>
          </select>
        </div>

        <label class="jira-ai-assign-checkbox-wrap">
          <input type="checkbox" id="jira-ai-assign-in-progress-cb">
          <span>Також перевести вибрані заявки в статус «В роботі»</span>
        </label>
      </div>
      <div class="jira-ai-whats-new-footer" style="gap: 8px;">
        <button type="button" id="jira-ai-assign-cancel-btn" class="aui-button">Скасувати</button>
        <button type="button" id="jira-ai-assign-submit-btn" class="aui-button aui-button-primary" disabled>Призначити</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const previewEl = overlay.querySelector('#jira-ai-assign-preview');
  const searchInput = overlay.querySelector('#jira-ai-assign-user-search');
  const userSelect = overlay.querySelector('#jira-ai-assign-user-select');
  const inProgressCb = overlay.querySelector('#jira-ai-assign-in-progress-cb');
  const cancelBtn = overlay.querySelector('#jira-ai-assign-cancel-btn');
  const submitBtn = overlay.querySelector('#jira-ai-assign-submit-btn');
  const rangeRadios = Array.from(overlay.querySelectorAll('input[name="jira-ai-assign-range"]'));

  let isSubmitting = false;
  let loadedUsers = [];
  let currentFound = { reporterName: 'заявника', periodLabel: 'за сьогодні', queueIssues: [] };
  let previewRequestId = 0;

  const closeModal = () => {
    if (isSubmitting) return;
    overlay.remove();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });
  cancelBtn.onclick = closeModal;

  const updateSubmitState = () => {
    const hasUser = Boolean(userSelect.value);
    const count = currentFound.queueIssues.length;
    submitBtn.disabled = isSubmitting || !hasUser || count === 0;
    submitBtn.textContent = count > 0 ? `Призначити (${count})` : 'Призначити';
  };

  const renderUserOptions = (users, filterText = '') => {
    const prevVal = userSelect.value;
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? users.filter(u =>
          (u.displayName || '').toLowerCase().includes(q) ||
          (u.name || '').toLowerCase().includes(q) ||
          (u.emailAddress || '').toLowerCase().includes(q)
        )
      : users;

    if (filtered.length === 0) {
      userSelect.innerHTML = '<option value="" disabled>Співробітників не знайдено</option>';
    } else {
      userSelect.innerHTML = filtered.map(u => {
        const val = u.name || u.accountId || '';
        const label = u.name ? `${u.displayName || u.name} (${u.name})` : (u.displayName || val);
        return `<option value="${escapeTooltipHtml(val)}" data-user-type="${u.name ? 'name' : 'accountId'}">${escapeTooltipHtml(label)}</option>`;
      }).join('');
      if (prevVal && Array.from(userSelect.options).some(o => o.value === prevVal)) {
        userSelect.value = prevVal;
      }
    }
    updateSubmitState();
  };

  const refreshPreview = async () => {
    const reqId = ++previewRequestId;
    const selectedRange = rangeRadios.find(r => r.checked)?.value || 'today';
    previewEl.textContent = '⏳ Пошук заявок у черзі SD...';
    previewEl.className = 'jira-ai-assign-preview';
    currentFound = { ...currentFound, queueIssues: [] };
    updateSubmitState();

    try {
      const res = await findReporterQueueIssues(issueKey, selectedRange);
      if (reqId !== previewRequestId) return;
      currentFound = res;
      if (res.queueIssues.length === 0) {
        previewEl.textContent = `Заявок від ${res.reporterName} у черзі SD (${res.periodLabel}) не знайдено.`;
      } else {
        previewEl.textContent = `Знайдено заявок: ${res.queueIssues.length} (${res.reporterName}, ${res.periodLabel}).`;
        previewEl.classList.add('has-issues');
      }
    } catch (err) {
      if (reqId !== previewRequestId) return;
      previewEl.textContent = `Помилка пошуку: ${err.message}`;
      previewEl.classList.add('is-error');
    }
    updateSubmitState();
  };

  rangeRadios.forEach(r => r.addEventListener('change', refreshPreview));
  userSelect.addEventListener('change', updateSubmitState);

  searchInput.addEventListener('input', () => {
    renderUserOptions(loadedUsers, searchInput.value);
  });

  submitBtn.onclick = async () => {
    const selectedOpt = userSelect.options[userSelect.selectedIndex];
    if (!selectedOpt || !selectedOpt.value || currentFound.queueIssues.length === 0 || isSubmitting) return;

    const userType = selectedOpt.dataset.userType || 'name';
    const targetUser = userType === 'accountId'
      ? { accountId: selectedOpt.value }
      : { name: selectedOpt.value };
    const targetUserLabel = selectedOpt.textContent;
    const alsoInProgress = inProgressCb.checked;

    isSubmitting = true;
    cancelBtn.disabled = true;
    submitBtn.disabled = true;
    rangeRadios.forEach(r => { r.disabled = true; });
    searchInput.disabled = true;
    userSelect.disabled = true;
    inProgressCb.disabled = true;

    let successCount = 0;
    const errors = [];
    const total = currentFound.queueIssues.length;

    for (let i = 0; i < total; i++) {
      const targetKey = currentFound.queueIssues[i].key;
      submitBtn.textContent = `⏳ ${i + 1}/${total}...`;
      try {
        await assignIssueToUser(targetKey, targetUser);
        if (alsoInProgress) {
          const transitionsResp = await fetch(`/rest/api/2/issue/${targetKey}/transitions`);
          if (transitionsResp.ok) {
            const transJson = await transitionsResp.json();
            const t = findInProgressTransition(transJson.transitions || []);
            if (t) {
              await fetch(`/rest/api/2/issue/${targetKey}/transitions`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Atlassian-Token': 'no-check'
                },
                body: JSON.stringify({ transition: { id: t.id } })
              });
            }
          }
        }
        successCount++;
        tooltipCache.delete(targetKey);
      } catch (err) {
        errors.push(`${targetKey}: ${err.message || 'помилка'}`);
      }
    }

    tooltipCache.delete(issueKey);
    isSubmitting = false;
    overlay.remove();

    if (errors.length === 0) {
      showPageActionToast(`✅ Призначено ${successCount} заявок на ${targetUserLabel}.`, 'success');
    } else if (successCount > 0) {
      showPageActionToast(`⚠️ Призначено: ${successCount}. Помилки: ${errors.join('; ')}`, 'error');
    } else {
      showPageActionToast(`❌ Помилка призначення: ${errors.join('; ')}`, 'error');
    }
  };

  // Запускаємо паралельно завантаження користувачів та підрахунок заявок
  refreshPreview();
  try {
    loadedUsers = await fetchAssignableUsers(issueKey);
    renderUserOptions(loadedUsers, searchInput.value);
  } catch (err) {
    userSelect.innerHTML = `<option value="" disabled>${escapeTooltipHtml(err.message)}</option>`;
  }
}

function injectTakeReporterIssuesButtons() {
  const transitionsMore = document.getElementById('opsbar-transitions_more');
  if (!transitionsMore || !transitionsMore.parentNode) return;
  if (!getCurrentOpenedIssueKey()) return;

  const parent = transitionsMore.parentNode;

  if (!enableTakeInProgressBtnSetting) {
    const existingTakeWrap = document.getElementById('jira-ai-take-dropdown-wrap');
    if (existingTakeWrap) existingTakeWrap.remove();
  } else if (!document.getElementById('jira-ai-take-dropdown-wrap')) {
    const wrap = document.createElement('span');
    wrap.id = 'jira-ai-take-dropdown-wrap';
    wrap.className = 'jira-ai-take-dropdown-wrap';

    const mainBtn = document.createElement('a');
    mainBtn.id = 'jira-ai-take-dropdown-btn';
    mainBtn.className = 'aui-button jira-ai-take-range-btn';
    mainBtn.href = '#';
    mainBtn.title = 'Взяти в роботу заявки заявника з черги SD';
    mainBtn.innerHTML = '⚡ Взяти в роботу ▾';

    const menu = document.createElement('div');
    menu.id = 'jira-ai-take-dropdown-menu';
    menu.className = 'jira-ai-take-dropdown-menu';
    menu.style.display = 'none';
    menu.innerHTML = `
      <button type="button" class="jira-ai-take-dropdown-item" data-range="today" title="Взяти в роботу всі заявки цього заявника в черзі SD за сьогодні">📅 За сьогодні</button>
      <button type="button" class="jira-ai-take-dropdown-item" data-range="7d" title="Взяти в роботу всі заявки цього заявника в черзі SD за останні 7 днів">🗓️ За 7 днів</button>
      <button type="button" class="jira-ai-take-dropdown-item" data-range="sla" title="Взяти в роботу всі заявки цього заявника з project=SD у черзі, де ще не прострочений SLA">⏱️ З не простроченим SLA</button>
    `;

    mainBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isBulkTakeBusy) return;
      menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
    };

    menu.querySelectorAll('.jira-ai-take-dropdown-item').forEach(item => {
      item.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        menu.style.display = 'none';
        handleTakeReporterIssues(item.dataset.range, mainBtn);
      };
    });

    wrap.appendChild(mainBtn);
    wrap.appendChild(menu);
    parent.appendChild(wrap);
  }

  if (!window.__jiraAiTakeDropdownDocListener) {
    window.__jiraAiTakeDropdownDocListener = true;
    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('jira-ai-take-dropdown-wrap');
      const menu = document.getElementById('jira-ai-take-dropdown-menu');
      if (wrap && menu && !wrap.contains(e.target)) {
        menu.style.display = 'none';
      }
    });
  }

  // Кнопка масового призначення іншому співробітнику (лише якщо є право призначати заявки)
  if (document.getElementById('assign-issue') && !document.getElementById('jira-ai-assign-bulk-btn')) {
    const assignBtn = document.createElement('a');
    assignBtn.id = 'jira-ai-assign-bulk-btn';
    assignBtn.className = 'aui-button jira-ai-assign-range-btn';
    assignBtn.href = '#';
    assignBtn.title = 'Призначити заявки цього заявника з черги SD іншому співробітнику';
    assignBtn.innerHTML = '👤 Назначити...';
    assignBtn.onclick = (e) => {
      e.preventDefault();
      openAssignReporterIssuesModal();
    };
    parent.appendChild(assignBtn);
  }
}

const DEFAULT_BULK_PRIORITY_OPTIONS = [
  { id: '10002', name: 'Критичний', iconUrl: '/images/icons/priorities/critical.svg' },
  { id: '10003', name: 'Високий', iconUrl: '/images/icons/priorities/high.svg' },
  { id: '10004', name: 'Середній', iconUrl: '/images/icons/priorities/medium.svg' },
  { id: '10005', name: 'Низький', iconUrl: '/images/icons/priorities/low.svg' }
];
let cachedJiraPriorities = null;
let jiraPrioritiesPromise = null;
let isBulkPriorityBusy = false;
let isBulkPriorityListenerAttached = false;
let bulkPrioritySyncTimer = null;

async function loadJiraPriorities() {
  if (cachedJiraPriorities) return cachedJiraPriorities;
  if (jiraPrioritiesPromise) return jiraPrioritiesPromise;

  jiraPrioritiesPromise = (async () => {
    try {
      const resp = await fetch('/rest/api/2/priority');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const byId = new Map(data.map(p => [String(p.id), p]));
        const preferredIds = ['10002', '10003', '10004', '10005'];
        const preferred = preferredIds
          .map(id => byId.get(id))
          .filter(Boolean)
          .map(p => ({ id: String(p.id), name: p.name, iconUrl: p.iconUrl || '' }));
        cachedJiraPriorities = preferred.length > 0
          ? preferred
          : data.map(p => ({ id: String(p.id), name: p.name, iconUrl: p.iconUrl || '' }));
        return cachedJiraPriorities;
      }
    } catch (err) {
      console.warn('[Jira-AI] Не вдалося завантажити /rest/api/2/priority, використовую стандартні:', err);
    }
    cachedJiraPriorities = DEFAULT_BULK_PRIORITY_OPTIONS;
    return cachedJiraPriorities;
  })();

  return jiraPrioritiesPromise;
}

function getSelectedQueueIssueKeys() {
  const checkedBoxes = document.querySelectorAll(
    'tr[data-issue-key] input[data-testid="issue-table-bulk-actions--hidden-checkbox"]:checked'
  );
  const keys = [];
  checkedBoxes.forEach(cb => {
    const row = cb.closest('tr[data-issue-key]');
    const key = row?.getAttribute('data-issue-key') || cb.getAttribute('aria-label');
    if (key && !keys.includes(key)) {
      keys.push(key);
    }
  });
  return keys;
}

function closeBulkPriorityMenu() {
  const menu = document.getElementById('jira-ai-bulk-priority-menu');
  if (menu) menu.classList.remove('open');
  const btn = document.getElementById('jira-ai-bulk-priority-btn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function positionBulkPriorityBar() {
  const bar = document.getElementById('jira-ai-bulk-priority-bar');
  if (!bar || bar.style.display === 'none') return;

  const toolbar = document.querySelector('div.UBTMcGaOce');
  if (!toolbar) {
    bar.style.display = 'none';
    closeBulkPriorityMenu();
    return;
  }

  const actions = toolbar.querySelectorAll('[data-testid="bulk-action-toolbar--action"]');
  const anchorEl = actions.length > 0 ? actions[actions.length - 1] : (toolbar.lastElementChild || toolbar);
  const rect = anchorEl.getBoundingClientRect();

  if (rect.width === 0 || rect.height === 0) {
    bar.style.display = 'none';
    closeBulkPriorityMenu();
    return;
  }

  const barHeight = bar.offsetHeight || 32;
  const left = Math.round(rect.right + 8);
  const top = Math.round(rect.top + (rect.height - barHeight) / 2);

  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
}

function updateBulkPriorityButtonState() {
  const bar = document.getElementById('jira-ai-bulk-priority-bar');
  const btn = document.getElementById('jira-ai-bulk-priority-btn');
  if (!bar || !btn) return;
  if (isBulkPriorityBusy) return;

  const toolbar = document.querySelector('div.UBTMcGaOce');
  const count = getSelectedQueueIssueKeys().length;
  const shouldShow = Boolean(toolbar) && count > 0;

  bar.style.display = shouldShow ? 'inline-flex' : 'none';
  if (!shouldShow) {
    closeBulkPriorityMenu();
  }
  btn.disabled = count === 0;
  btn.textContent = count > 0 ? `Пріоритет (${count}) ▾` : 'Пріоритет ▾';
  if (shouldShow) {
    positionBulkPriorityBar();
  }
}

function updateIssueRowPriorityInDom(issueKey, priority) {
  const row = document.querySelector(`tr[data-issue-key="${issueKey}"]`);
  if (!row) return;
  const img = row.querySelector('td[data-testid="issue-table--cell-2"] img, button[aria-label*="priority"] img');
  if (img) {
    if (priority.iconUrl) img.src = priority.iconUrl;
    img.alt = priority.name;
    img.title = priority.name;
  }
}

async function updateIssuePriority(issueKey, priorityId) {
  const resp = await fetch(`/rest/api/2/issue/${issueKey}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Atlassian-Token': 'no-check'
    },
    body: JSON.stringify({
      fields: {
        priority: { id: String(priorityId) }
      }
    })
  });
  if (!resp.ok) {
    let errText = `HTTP ${resp.status}`;
    try {
      const errJson = await resp.json();
      if (Array.isArray(errJson.errorMessages) && errJson.errorMessages.length > 0) {
        errText = errJson.errorMessages.join(', ');
      } else if (errJson.errors && Object.keys(errJson.errors).length > 0) {
        errText = Object.values(errJson.errors).join(', ');
      }
    } catch (_) {
      // ignore json parse error
    }
    throw new Error(errText);
  }
}

async function renderBulkPriorityMenuItems(menu) {
  const priorities = await loadJiraPriorities();
  menu.innerHTML = '';
  priorities.forEach(priority => {
    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = 'jira-ai-bulk-priority-item';
    itemBtn.dataset.priorityId = priority.id;

    if (priority.iconUrl) {
      const img = document.createElement('img');
      img.src = priority.iconUrl;
      img.alt = priority.name;
      img.width = 16;
      img.height = 16;
      img.onerror = () => { img.style.display = 'none'; };
      itemBtn.appendChild(img);
    }

    const label = document.createElement('span');
    label.textContent = priority.name;
    itemBtn.appendChild(label);

    itemBtn.onclick = async () => {
      closeBulkPriorityMenu();
      await applyBulkPriority(priority);
    };

    menu.appendChild(itemBtn);
  });
}

async function applyBulkPriority(priority) {
  if (isBulkPriorityBusy) return;
  const selectedKeys = getSelectedQueueIssueKeys();
  if (selectedKeys.length === 0) {
    showPageActionToast('Оберіть хоча б одну заявку в таблиці.', 'error');
    return;
  }

  const btn = document.getElementById('jira-ai-bulk-priority-btn');
  isBulkPriorityBusy = true;
  if (btn) btn.disabled = true;

  let successCount = 0;
  const errors = [];
  const total = selectedKeys.length;

  for (let i = 0; i < total; i++) {
    const targetKey = selectedKeys[i];
    if (btn) btn.textContent = `⏳ ${i + 1}/${total}...`;
    try {
      await updateIssuePriority(targetKey, priority.id);
      updateIssueRowPriorityInDom(targetKey, priority);
      successCount++;
      tooltipCache.delete(targetKey);
    } catch (err) {
      errors.push(`${targetKey}: ${err.message || 'помилка'}`);
    }
  }

  isBulkPriorityBusy = false;

  if (errors.length === 0) {
    showPageActionToast(`✅ Пріоритет "${priority.name}" встановлено для ${successCount} заявок.`, 'success');
    // Знімаємо виділення з чекбоксів у таблиці, щоб приховати панель після завершення
    document.querySelectorAll('tr[data-issue-key] input[data-testid="issue-table-bulk-actions--hidden-checkbox"]:checked')
      .forEach(cb => cb.click());
    setTimeout(updateBulkPriorityButtonState, 0);
  } else if (successCount > 0) {
    showPageActionToast(`⚠️ Оновлено: ${successCount}. Помилки: ${errors.join('; ')}`, 'error');
    updateBulkPriorityButtonState();
  } else {
    showPageActionToast(`❌ Помилка зміни пріоритету: ${errors.join('; ')}`, 'error');
    updateBulkPriorityButtonState();
  }
}

function syncBulkPriorityBarVisibilityAndState() {
  const bar = document.getElementById('jira-ai-bulk-priority-bar');
  if (!bar) return;
  const isQueuePage = Boolean(document.querySelector('div.UBTMcGaOce') || document.getElementById('queue-actions') || document.querySelector('tr[data-issue-key] input[data-testid="issue-table-bulk-actions--hidden-checkbox"]'));
  if (!isQueuePage) {
    bar.style.display = 'none';
    closeBulkPriorityMenu();
    return;
  }
  updateBulkPriorityButtonState();
}

function injectBulkPriorityControls() {
  if (!isBulkPriorityListenerAttached) {
    isBulkPriorityListenerAttached = true;
    document.addEventListener('change', (e) => {
      if (e.target.matches('input[data-testid="issue-table-bulk-actions--hidden-checkbox"], #header-selection-checkbox')) {
        setTimeout(updateBulkPriorityButtonState, 30);
      }
    });
    document.addEventListener('click', (e) => {
      const bar = document.getElementById('jira-ai-bulk-priority-bar');
      if (bar && !bar.contains(e.target)) {
        closeBulkPriorityMenu();
      }
    });
    window.addEventListener('scroll', positionBulkPriorityBar, { passive: true, capture: true });
    window.addEventListener('resize', positionBulkPriorityBar, { passive: true });
  }

  if (document.getElementById('jira-ai-bulk-priority-bar')) {
    clearTimeout(bulkPrioritySyncTimer);
    bulkPrioritySyncTimer = setTimeout(syncBulkPriorityBarVisibilityAndState, 100);
    return;
  }

  const isQueuePage = Boolean(document.querySelector('div.UBTMcGaOce') || document.getElementById('queue-actions') || document.querySelector('tr[data-issue-key] input[data-testid="issue-table-bulk-actions--hidden-checkbox"]'));
  if (!isQueuePage) return;

  const bar = document.createElement('div');
  bar.id = 'jira-ai-bulk-priority-bar';
  bar.className = 'jira-ai-bulk-priority-bar';
  bar.style.display = 'none';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'jira-ai-bulk-priority-btn';
  btn.className = 'aui-button jira-ai-bulk-priority-btn';
  btn.textContent = 'Пріоритет ▾';
  btn.title = 'Змінити пріоритет виділених заявок';
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');

  const menu = document.createElement('div');
  menu.id = 'jira-ai-bulk-priority-menu';
  menu.className = 'jira-ai-bulk-priority-menu';

  btn.onclick = async (e) => {
    e.stopPropagation();
    if (isBulkPriorityBusy) return;
    const isOpen = menu.classList.contains('open');
    if (isOpen) {
      closeBulkPriorityMenu();
      return;
    }
    if (menu.children.length === 0) {
      await renderBulkPriorityMenuItems(menu);
    }
    menu.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
  };

  bar.appendChild(btn);
  bar.appendChild(menu);
  document.body.appendChild(bar);
  loadJiraPriorities();
  updateBulkPriorityButtonState();
}

// --- Масове повернення заявок на першу лінію (L1) ---
function parseBulkIssueKeys(rawText) {
  if (!rawText) return [];
  const seen = new Set();
  const result = [];

  const addKey = (key) => {
    const normalized = key.toUpperCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  };

  // Спочатку витягуємо повні ключі (наприклад, SD-123456), у тому числі з URL
  const fullKeyRegex = /\b([a-zA-Z][a-zA-Z0-9]{1,15}-\d+)\b/g;
  const maskedText = rawText.replace(fullKeyRegex, (match) => {
    addKey(match);
    return ' ';
  });

  // Потім окремі числові номери (наприклад, 123456 -> SD-123456)
  const numRegex = /\b(\d{4,})\b/g;
  let numMatch;
  while ((numMatch = numRegex.exec(maskedText)) !== null) {
    addKey(`SD-${numMatch[1]}`);
  }

  return result;
}

function findReturnToL1Transition(transitions) {
  if (!Array.isArray(transitions) || transitions.length === 0) return null;
  const byId = transitions.find(t => String(t.id) === '151');
  if (byId) return byId;

  return transitions.find(t => {
    const name = (t.name || '').toLowerCase();
    return name.includes('повернути на l1') || (name.includes('повернут') && name.includes('l1'));
  }) || null;
}

async function fetchIssueTransitions(issueKey) {
  const resp = await fetch(`/rest/api/2/issue/${encodeURIComponent(issueKey)}/transitions`);
  if (!resp.ok) {
    let errText = '';
    try {
      const errJson = await resp.json();
      errText = (errJson.errorMessages || []).join('; ') || Object.values(errJson.errors || {}).join('; ');
    } catch (_) {}
    throw new Error(errText || `HTTP ${resp.status}`);
  }
  const json = await resp.json();
  return json.transitions || [];
}

async function executeJiraTransition(issueKey, transitionId, internalCommentText = '') {
  const payload = {
    transition: { id: String(transitionId) }
  };

  if (internalCommentText && internalCommentText.trim()) {
    payload.update = {
      comment: [
        {
          add: {
            body: internalCommentText.trim(),
            properties: [
              {
                key: 'sd.public.comment',
                value: { internal: true }
              }
            ]
          }
        }
      ]
    };
  }

  const resp = await fetch(`/rest/api/2/issue/${encodeURIComponent(issueKey)}/transitions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Atlassian-Token': 'no-check'
    },
    body: JSON.stringify(payload)
  });

  if (!resp.ok) {
    let errText = '';
    try {
      const errJson = await resp.json();
      errText = (errJson.errorMessages || []).join('; ') || Object.values(errJson.errors || {}).join('; ');
    } catch (_) {}
    throw new Error(errText || `Помилка переходу (${resp.status})`);
  }
}

async function returnSingleIssueToL1(issueKey, internalCommentText, currentUser) {
  const transitions = await fetchIssueTransitions(issueKey);
  let l1Transition = findReturnToL1Transition(transitions);

  if (l1Transition) {
    await executeJiraTransition(issueKey, l1Transition.id, internalCommentText);
    return { tookInProgress: false };
  }

  // Якщо перехід на L1 ще недоступний, пробуємо спершу взяти заявку в роботу
  const inProgressTransition = findInProgressTransition(transitions);
  if (!inProgressTransition) {
    throw new Error('Перехід «Повернути на L1» та «Взяти в роботу» недоступні у поточному статусі');
  }

  if (currentUser) {
    try {
      await assignIssueToUser(issueKey, currentUser);
    } catch (_) {
      // Продовжуємо, якщо призначення не обов'язкове або вже встановлене
    }
  }

  await executeJiraTransition(issueKey, inProgressTransition.id, '');

  const updatedTransitions = await fetchIssueTransitions(issueKey);
  l1Transition = findReturnToL1Transition(updatedTransitions);
  if (!l1Transition) {
    throw new Error('Перехід «Повернути на L1» недоступний навіть після взяття в роботу');
  }

  await executeJiraTransition(issueKey, l1Transition.id, internalCommentText);
  return { tookInProgress: true };
}

async function openBulkReturnL1Modal() {
  const existing = document.getElementById('jira-ai-bulk-l1-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'jira-ai-bulk-l1-overlay';
  overlay.className = 'jira-ai-whats-new-overlay';

  overlay.innerHTML = `
    <div class="jira-ai-whats-new-modal jira-ai-bulk-l1-modal" role="dialog" aria-modal="true" aria-label="Масове повернення заявок на L1">
      <div class="jira-ai-whats-new-header">
        <h3>↩️ Масове повернення заявок на L1</h3>
      </div>
      <div class="jira-ai-whats-new-body">
        <div class="jira-ai-assign-section">
          <label class="jira-ai-assign-label" for="jira-ai-bulk-l1-keys">1. Список заявок (через кому, пробіл або з нового рядка):</label>
          <textarea id="jira-ai-bulk-l1-keys" class="jira-ai-bulk-l1-textarea" rows="3" placeholder="Наприклад: SD-240481, 240482 240483"></textarea>
          <div id="jira-ai-bulk-l1-keys-preview" class="jira-ai-assign-preview">Розпізнано заявок: 0</div>
        </div>

        <div class="jira-ai-assign-section">
          <label class="jira-ai-assign-label" for="jira-ai-bulk-l1-tpl-search">2. Шаблон внутрішнього коментаря (Тип рішення = L1):</label>
          <input type="text" id="jira-ai-bulk-l1-tpl-search" class="jira-ai-assign-input" placeholder="Пошук шаблону за назвою, тегом або текстом...">
          <select id="jira-ai-bulk-l1-tpl-select" class="jira-ai-assign-select" size="5">
            <option value="" disabled>Завантаження шаблонів L1 з Google Таблиці...</option>
          </select>
        </div>

        <div class="jira-ai-assign-section" style="margin-bottom: 0;">
          <label class="jira-ai-assign-label" for="jira-ai-bulk-l1-comment">3. Внутрішній коментар (можна відредагувати перед відправкою):</label>
          <textarea id="jira-ai-bulk-l1-comment" class="jira-ai-bulk-l1-textarea" rows="4" placeholder="Оберіть шаблон вище або введіть текст внутрішнього коментаря..."></textarea>
        </div>

        <div id="jira-ai-bulk-l1-results" class="jira-ai-bulk-l1-results" style="display: none;"></div>
      </div>
      <div class="jira-ai-whats-new-footer" style="gap: 8px;">
        <button type="button" id="jira-ai-bulk-l1-cancel-btn" class="aui-button">Закрити</button>
        <button type="button" id="jira-ai-bulk-l1-submit-btn" class="aui-button aui-button-primary" disabled>Повернути на L1</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const keysTextarea = overlay.querySelector('#jira-ai-bulk-l1-keys');
  const keysPreview = overlay.querySelector('#jira-ai-bulk-l1-keys-preview');
  const tplSearch = overlay.querySelector('#jira-ai-bulk-l1-tpl-search');
  const tplSelect = overlay.querySelector('#jira-ai-bulk-l1-tpl-select');
  const commentTextarea = overlay.querySelector('#jira-ai-bulk-l1-comment');
  const resultsBox = overlay.querySelector('#jira-ai-bulk-l1-results');
  const cancelBtn = overlay.querySelector('#jira-ai-bulk-l1-cancel-btn');
  const submitBtn = overlay.querySelector('#jira-ai-bulk-l1-submit-btn');

  let isSubmitting = false;
  let l1Templates = [];
  let filteredTemplates = [];

  const closeModal = () => {
    if (isSubmitting) return;
    overlay.remove();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });
  cancelBtn.onclick = closeModal;

  const updateState = () => {
    const keys = parseBulkIssueKeys(keysTextarea.value);
    const hasComment = commentTextarea.value.trim().length > 0;

    if (keys.length === 0) {
      keysPreview.textContent = 'Розпізнано заявок: 0';
    } else {
      const previewSample = keys.slice(0, 6).join(', ');
      const suffix = keys.length > 6 ? ` ... (+${keys.length - 6})` : '';
      keysPreview.textContent = `Розпізнано заявок: ${keys.length} (${previewSample}${suffix})`;
    }

    submitBtn.disabled = isSubmitting || keys.length === 0 || !hasComment;
    if (!isSubmitting) {
      submitBtn.textContent = keys.length > 0 ? `Повернути на L1 (${keys.length})` : 'Повернути на L1';
    }
  };

  const renderTemplates = (queryText = '') => {
    const q = queryText.trim().toLowerCase();
    filteredTemplates = q
      ? l1Templates.filter(item =>
          (item.name || '').toLowerCase().includes(q) ||
          (item.tag || '').toLowerCase().includes(q) ||
          (item.template || '').toLowerCase().includes(q)
        )
      : l1Templates;

    if (filteredTemplates.length === 0) {
      tplSelect.innerHTML = '<option value="" disabled>Шаблони з Типом рішення = L1 не знайдено</option>';
      return;
    }

    tplSelect.innerHTML = filteredTemplates.map((item, idx) => {
      const prefix = item.tag ? `[${item.tag}] ` : '';
      const label = `${prefix}${item.name || '(без назви)'}`;
      return `<option value="${idx}">${escapeTooltipHtml(label)}</option>`;
    }).join('');
  };

  keysTextarea.addEventListener('input', updateState);
  commentTextarea.addEventListener('input', updateState);
  tplSearch.addEventListener('input', () => renderTemplates(tplSearch.value));

  tplSelect.addEventListener('change', () => {
    const idx = Number(tplSelect.value);
    const selected = filteredTemplates[idx];
    if (selected) {
      commentTextarea.value = selected.template || '';
      updateState();
    }
  });

  submitBtn.onclick = async () => {
    if (isSubmitting) return;
    const keys = parseBulkIssueKeys(keysTextarea.value);
    const commentText = commentTextarea.value.trim();
    if (keys.length === 0 || !commentText) return;

    isSubmitting = true;
    keysTextarea.disabled = true;
    tplSearch.disabled = true;
    tplSelect.disabled = true;
    commentTextarea.disabled = true;
    cancelBtn.disabled = true;
    submitBtn.disabled = true;

    resultsBox.style.display = 'block';
    resultsBox.innerHTML = '⏳ Підготовка...';

    let currentUser = null;
    try {
      currentUser = await getCurrentJiraUser();
    } catch (_) {
      // Якщо не вдалося отримати користувача, спробуємо перехід без перепризначення
    }

    let okCount = 0;
    let tookInProgressCount = 0;
    const errors = [];

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      submitBtn.textContent = `⏳ ${i + 1}/${keys.length}...`;
      resultsBox.innerHTML = `⏳ Обробка <strong>${escapeTooltipHtml(key)}</strong> (${i + 1} з ${keys.length})...`;
      try {
        const res = await returnSingleIssueToL1(key, commentText, currentUser);
        okCount++;
        if (res.tookInProgress) tookInProgressCount++;
        tooltipCache.delete(key);
      } catch (err) {
        errors.push(`${key}: ${err.message || 'помилка'}`);
      }
    }

    isSubmitting = false;
    keysTextarea.disabled = false;
    tplSearch.disabled = false;
    tplSelect.disabled = false;
    commentTextarea.disabled = false;
    cancelBtn.disabled = false;
    updateState();

    const summaryParts = [
      `✅ Повернуто на L1: <strong>${okCount}</strong> з ${keys.length}` +
      (tookInProgressCount > 0 ? ` (з них взято в роботу: ${tookInProgressCount})` : '')
    ];

    if (errors.length > 0) {
      summaryParts.push(`<div style="margin-top:6px; color:#de350b;">❌ Помилки (${errors.length}):<br>${errors.map(e => escapeTooltipHtml(e)).join('<br>')}</div>`);
      resultsBox.innerHTML = summaryParts.join('');
    } else {
      resultsBox.innerHTML = summaryParts.join('');
      showPageActionToast(`✅ Повернуто на L1 заявок: ${okCount}.`, 'success');
    }
  };

  updateState();
  keysTextarea.focus();

  try {
    if (typeof fetchSheetData !== 'function') {
      throw new Error('Модуль таблиць (sheets.js) недоступний');
    }
    const allRows = await fetchSheetData();
    l1Templates = allRows.filter(item => {
      const res = (item.resolution || '').trim().toLowerCase();
      return (res === 'l1' || /\bl1\b/.test(res)) && (item.template || '').trim().length > 0;
    });
    renderTemplates(tplSearch.value);
  } catch (err) {
    tplSelect.innerHTML = `<option value="" disabled>${escapeTooltipHtml(err.message || 'Помилка завантаження шаблонів')}</option>`;
  }
}

function injectBulkReturnL1HeaderButton() {
  const existingItem = document.getElementById('jira-ai-bulk-l1-nav-item');
  if (!enableBulkReturnL1BtnSetting) {
    if (existingItem) existingItem.remove();
    return;
  }
  if (existingItem) return;

  const primaryNav = document.querySelector('#header .aui-header-primary > ul.aui-nav, #header .aui-header-primary ul.aui-nav');
  if (!primaryNav) return;

  const li = document.createElement('li');
  li.id = 'jira-ai-bulk-l1-nav-item';
  li.className = 'jira-ai-bulk-l1-nav-item';

  const btn = document.createElement('a');
  btn.id = 'jira-ai-bulk-l1-btn';
  btn.className = 'jira-ai-bulk-l1-btn';
  btn.href = '#';
  btn.title = 'Масове повернення заявок на L1';
  btn.textContent = '↩️ L1';
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openBulkReturnL1Modal();
  };

  li.appendChild(btn);

  const slaWrapper = document.getElementById('jira-ai-sla-top-badge-wrapper');
  const createMenu = document.getElementById('create-menu') || document.querySelector('#create-menu');

  if (slaWrapper && slaWrapper.parentNode === primaryNav) {
    primaryNav.insertBefore(li, slaWrapper.nextSibling);
  } else if (createMenu && createMenu.parentNode === primaryNav) {
    primaryNav.insertBefore(li, createMenu.nextSibling);
  } else {
    primaryNav.appendChild(li);
  }
}

// --- Ініціалізація ---
const observer = new MutationObserver(() => {
  if (!isExtensionContextValid()) {
    observer.disconnect();
    return;
  }
  injectAIButtonIntoDialog();
  injectComplexitySelector();
  injectAiEvaluationSelector();
  injectTakeReporterIssuesButtons();
  injectBulkReturnL1HeaderButton();
  injectBulkPriorityControls();
  validateTicketServiceAndClosing();
  safeStorageGet({ enableIPHighlighting: true, enablePhoneHighlighting: true, enableBarcodeHighlighting: true, enableExtraHighlighting: true, enablePCHighlighting: true }, (items) => {
    if (items.enableIPHighlighting || items.enablePhoneHighlighting || items.enableBarcodeHighlighting || items.enableExtraHighlighting || items.enablePCHighlighting) processHighlights();
  });
});

observer.observe(document.body, { childList: true, subtree: true });
injectAIButtonIntoDialog();
injectComplexitySelector();
injectAiEvaluationSelector();
injectTakeReporterIssuesButtons();
injectBulkReturnL1HeaderButton();
validateTicketServiceAndClosing();

// Перевіряємо налаштування перед запуском
safeStorageGet({ 
  enableQueueTooltip: true, 
  enableIPHighlighting: true, 
  enablePhoneHighlighting: true,
  enableBarcodeHighlighting: true,
  enableExtraHighlighting: true,
  enablePCHighlighting: true,
  enableAttachmentFiltering: true
}, (items) => {
  if (items.enableQueueTooltip) {
    initQueueEnhancements();
  }
  if (items.enableIPHighlighting || items.enablePhoneHighlighting || items.enableBarcodeHighlighting || items.enableExtraHighlighting || items.enablePCHighlighting) {
    processHighlights();
  }
  if (items.enableAttachmentFiltering) {
    initAttachmentFilter();
  }
});

// Функція для застосування темної теми до тултіпа
function applyTheme(isDark) {
  if (currentTooltip) {
    if (isDark) {
      currentTooltip.classList.add('jira-ai-tooltip-dark');
    } else {
      currentTooltip.classList.remove('jira-ai-tooltip-dark');
    }
  }
}

// MutationObserver для відстеження data-color-mode на <html>
const htmlObserver = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    if (mutation.type === 'attributes' && mutation.attributeName === 'data-color-mode') {
      const isDark = document.documentElement.getAttribute('data-color-mode') === 'dark';
      applyTheme(isDark);
    }
  });
});

// Запускаємо observer на <html>
htmlObserver.observe(document.documentElement, { attributes: true });

// Оновлюємо showIssueTooltip, щоб застосовувати тему відразу
async function showIssueTooltip(key, x, y) {
  if (isTooltipBusy) return;
  if (currentTooltip) currentTooltip.remove();

  currentTooltip = document.createElement('div');
  currentTooltip.className = 'jira-ai-tooltip';
  currentTooltip.style.left = `${x + 15}px`;
  currentTooltip.style.top = `${y + 15}px`;
  
  // Перевіряємо поточну тему і застосовуємо її
  const isDark = document.documentElement.getAttribute('data-color-mode') === 'dark';
  if (isDark) currentTooltip.classList.add('jira-ai-tooltip-dark');

  // Якщо мишка зайшла в тултіп — скасовуємо таймер закриття
  currentTooltip.onmouseenter = () => {
    clearTimeout(tooltipHideTimeout);
  };

  // Коли мишка виходить з тултіпа — запускаємо таймер закриття
  currentTooltip.onmouseleave = () => {
    tooltipHideTimeout = setTimeout(hideTooltip, 200);
  };

  currentTooltip.innerHTML = `<div class="ai-tooltip-header">Завантаження ${key}...</div><div class="ai-tooltip-body"><div class="ai-pulse"></div></div>`;
  document.body.appendChild(currentTooltip);

  try {
    let data;
    if (tooltipCache.has(key)) {
      data = tooltipCache.get(key);
    } else {
      const issueResp = await fetch(`/rest/api/2/issue/${key}?fields=description,reporter,summary,status`);
      const issue = await issueResp.json();
      
      let description = issue.fields.description || 'Опис відсутній';
	  description = cleanJiraMarkup(description);
      const reporter = issue.fields.reporter;
      const reporterKey = reporter.name;

      let otherIssues = [];
      if (reporterKey) {
        const searchJql = `reporter = "${reporterKey}" AND key != ${key} ORDER BY created DESC`;
        const searchResp = await fetch(`/rest/api/2/search?jql=${encodeURIComponent(searchJql)}&maxResults=10&fields=summary,status,created`);
        const searchResult = await searchResp.json();
        otherIssues = searchResult.issues || [];
      }

      data = { summary: issue.fields.summary, description, status: issue.fields.status, otherIssues, reporterName: reporter?.displayName || 'Анонім' };
      tooltipCache.set(key, data);
    }

    renderTooltipContent(data, key);
  } catch (err) {
    currentTooltip.innerHTML = `<div class="ai-tooltip-body" style="color:red;">Помилка завантаження даних</div>`;
  }
}


// --- Секція інформування про оновлення "Що нового" (Варіант А) ---
async function checkWhatsNew() {
  try {
    const currentVersion = chrome.runtime.getManifest().version;
    const { lastSeenVersion } = await chrome.storage.local.get({ lastSeenVersion: '0.0' });

    if (currentVersion !== lastSeenVersion) {
      const majorMinor = currentVersion.split('.').slice(0, 2).join('.');
      const changelogData = window.CHANGELOG?.[currentVersion] || window.CHANGELOG?.[majorMinor];
      if (changelogData) {
        showWhatsNewModal(changelogData, currentVersion);
      } else {
        // Якщо окремого опису для версії немає, зберігаємо поточну версію
        chrome.storage.local.set({ lastSeenVersion: currentVersion });
      }
    }
  } catch (e) {
    console.warn('[Jira AI Helper] Помилка перевірки оновлення версії:', e);
  }
}

function showWhatsNewModal(data, version) {
  if (document.getElementById('jira-ai-whats-new-overlay')) return;

  const overlay = document.createElement('div');
  overlay.id = 'jira-ai-whats-new-overlay';
  overlay.className = 'jira-ai-whats-new-overlay';

  const featuresHtml = (data.features || []).map(f => `
    <div class="jira-ai-whats-new-feature">
      <div class="jira-ai-whats-new-feature-title">
        <span style="font-size: 18px;">${f.icon || '✨'}</span>
        <strong>${f.title}</strong>
      </div>
      <div class="jira-ai-whats-new-feature-desc">${f.desc}</div>
      ${f.highlights ? `
        <ul style="margin: 8px 0 0 18px; padding: 0; color: #5e6c84; font-size: 12px; line-height: 1.6;">
          ${f.highlights.map(h => `<li>${h}</li>`).join('')}
        </ul>
      ` : ''}
      ${f.notice ? `<div class="jira-ai-whats-new-notice">${f.notice}</div>` : ''}
    </div>
  `).join('');

  overlay.innerHTML = `
    <div class="jira-ai-whats-new-modal" role="dialog" aria-modal="true">
      <div class="jira-ai-whats-new-header">
        <h3>${data.title}</h3>
      </div>
      <div class="jira-ai-whats-new-body">
        ${featuresHtml}
      </div>
      <div class="jira-ai-whats-new-footer">
        <button type="button" id="jira-ai-whats-new-close-btn" class="aui-button aui-button-primary">
          Зрозуміло
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const closeModal = () => {
    chrome.storage.local.set({ lastSeenVersion: version });
    overlay.remove();
  };

  overlay.querySelector('#jira-ai-whats-new-close-btn').onclick = (e) => {
    e.preventDefault();
    closeModal();
  };

  overlay.querySelector('#jira-ai-whats-new-settings-btn').onclick = (e) => {
    e.preventDefault();
    closeModal();
    window.open(chrome.runtime.getURL('options.html'), '_blank');
  };
}

// Запуск перевірки оновлення після готовності DOM
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(checkWhatsNew, 1200));
} else {
  setTimeout(checkWhatsNew, 1200);
}
