// extension/newFrontBadge.js
// Візуальне маркування заявок ВПЗ: Новий фронт / АРМ ВЗ та дата планового переходу

(function () {
  'use strict';

  const NF_CONFIG = {
    tableRowSelector: 'tr[data-issue-key], tr[data-issuekey], #issuetable tr, table.aui tr[data-issuekey], tr.issuerow, tr[data-testid^="issue-table--row-"]',
    bannerId: 'jira-ai-nf-issue-banner',
    rowBadgeClass: 'jira-ai-nf-badge',
    rowNewFrontClass: 'jira-ai-nf-row-newfront',
    rowArmClass: 'jira-ai-nf-row-arm',
    defaultCsvUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSXqGQGGayPzNjjBM0xIaC99ZEHZj4FmHVoTHStqZ98U1EWVWoX8T7ZwAl_39YOCwfy-1748Sqn2WdU/pub?gid=121663815&single=true&output=csv'
  };

  let enabled = true;
  let newFrontMap = {};
  let requestedInitialSync = false;
  let currentIssueFetchKey = null;
  const issueIndexCache = new Map(); // { issueKey: postIndex }

  function isContextValid() {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  }

  function extractPostIndex(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    // Пошук 5-значного індексу (або окремого числа з 5 цифр)
    const exactMatch = str.match(/^(\d{5})$/);
    if (exactMatch) return exactMatch[1];
    const startMatch = str.match(/^(\d{5})(?:\s|$|[-–—,.])/);
    if (startMatch) return startMatch[1];
    const anyMatch = str.match(/(?<!\d)(\d{5})(?!\d)/);
    return anyMatch ? anyMatch[1] : '';
  }

  function getEntryByIndex(postIndex) {
    if (!postIndex || !newFrontMap) return null;
    const entry = newFrontMap[postIndex];
    if (!Array.isArray(entry)) return null;
    return {
      index: postIndex,
      isNewFront: entry[0] === 1,
      plannedDate: entry[1] || ''
    };
  }

  function buildBadgeTitle(info) {
    if (info.isNewFront) {
      return info.plannedDate
        ? `Новий фронт • ВПЗ ${info.index} (дата черги: ${info.plannedDate})`
        : `Новий фронт • ВПЗ ${info.index}`;
    }
    return info.plannedDate
      ? `АРМ ВЗ • ВПЗ ${info.index} • План переходу на НФ: ${info.plannedDate}`
      : `АРМ ВЗ • ВПЗ ${info.index} • Дата переходу не вказана`;
  }

  function clearQueueBadges() {
    document.querySelectorAll(`.${NF_CONFIG.rowBadgeClass}`).forEach(el => el.remove());
    document.querySelectorAll(`.${NF_CONFIG.rowNewFrontClass}, .${NF_CONFIG.rowArmClass}`).forEach(el => {
      el.classList.remove(NF_CONFIG.rowNewFrontClass, NF_CONFIG.rowArmClass);
    });
  }

  function removeIssueBanner() {
    const banner = document.getElementById(NF_CONFIG.bannerId);
    if (banner) banner.remove();
  }

  function extractRowPostIndex(row) {
    // 1. Поле Індекс (customfield_10618)
    const indexCell = row.querySelector('[data-cell-name$="_customfield_10618"], td.customfield_10618');
    if (indexCell) {
      const fromCell = extractPostIndex(indexCell.textContent);
      if (fromCell) return fromCell;
    }

    // 2. Атрибут rel у тригера профілю заявника (наприклад: button rel="59420")
    const reporterRelEl = row.querySelector('td[data-testid="issue-table--cell-8"] [rel], td.reporter [rel], .RP2f4ExqlZ [rel]');
    if (reporterRelEl) {
      const fromRel = extractPostIndex(reporterRelEl.getAttribute('rel'));
      if (fromRel) return fromRel;
    }

    // 3. Будь-який rel="DDDDD" у комірці заявника/учасника (customfield_10302)
    const reporterNameEl = row.querySelector('td[data-testid="issue-table--cell-8"] .sOVutJOiTy, td.reporter, [data-cell-name$="_customfield_10302"]');
    if (reporterNameEl) {
      const fromText = extractPostIndex(reporterNameEl.textContent);
      if (fromText) return fromText;
    }

    // 4. Fallback: шукаємо будь-який user-hover з 5-значним rel
    const anyUserRel = row.querySelector('.user-hover-trigger[rel], a.user-hover[rel]');
    if (anyUserRel) {
      const fromAnyRel = extractPostIndex(anyUserRel.getAttribute('rel'));
      if (fromAnyRel) return fromAnyRel;
    }

    return '';
  }

  function findBadgeTargetInRow(row) {
    // Найзручніше показувати мітку поруч з іменем заявника
    return (
      row.querySelector('td[data-testid="issue-table--cell-8"] .sOVutJOiTy') ||
      row.querySelector('td.reporter') ||
      row.querySelector('td[data-testid="issue-table--cell-8"]') ||
      row.querySelector('[data-cell-name$="_summary"] p') ||
      row.querySelector('td.summary p') ||
      row.querySelector('[data-cell-name$="_issuekey"]')
    );
  }

  function markQueueRows() {
    if (!enabled || Object.keys(newFrontMap).length === 0) {
      clearQueueBadges();
      return;
    }

    const rows = document.querySelectorAll(NF_CONFIG.tableRowSelector);
    rows.forEach(row => {
      const postIndex = extractRowPostIndex(row);
      const info = getEntryByIndex(postIndex);
      const existingBadge = row.querySelector(`.${NF_CONFIG.rowBadgeClass}`);

      if (!info) {
        if (existingBadge) existingBadge.remove();
        row.classList.remove(NF_CONFIG.rowNewFrontClass, NF_CONFIG.rowArmClass);
        return;
      }

      const rowClass = info.isNewFront ? NF_CONFIG.rowNewFrontClass : NF_CONFIG.rowArmClass;
      const otherRowClass = info.isNewFront ? NF_CONFIG.rowArmClass : NF_CONFIG.rowNewFrontClass;
      row.classList.remove(otherRowClass);
      if (!row.classList.contains(rowClass)) {
        row.classList.add(rowClass);
      }

      const expectedMode = info.isNewFront ? 'new' : 'arm';
      if (existingBadge && existingBadge.dataset.nfIndex === info.index && existingBadge.dataset.nfMode === expectedMode && existingBadge.dataset.nfDate === info.plannedDate) {
        return;
      }
      if (existingBadge) existingBadge.remove();

      const target = findBadgeTargetInRow(row);
      if (!target) return;

      const badge = document.createElement('span');
      badge.className = `${NF_CONFIG.rowBadgeClass} ${info.isNewFront ? 'jira-ai-nf-badge--new' : 'jira-ai-nf-badge--arm'}`;
      badge.dataset.nfIndex = info.index;
      badge.dataset.nfMode = expectedMode;
      badge.dataset.nfDate = info.plannedDate;
      badge.title = buildBadgeTitle(info);
      badge.textContent = info.isNewFront ? 'НФ' : 'АРМ';

      target.appendChild(badge);
    });
  }

  function getCurrentIssueKey() {
    const match = window.location.href.match(/\/([A-Z][A-Z0-9]+-\d+)(?:\/|$|\?|#)/i);
    if (match && match[1]) return match[1].toUpperCase();
    const keyEl = document.querySelector('#key-val');
    if (keyEl) {
      const m = keyEl.textContent.trim().match(/^([A-Z][A-Z0-9]+-\d+)$/i);
      if (m) return m[1].toUpperCase();
    }
    return null;
  }

  function extractIssuePostIndexFromDom() {
    // 1. Поле Індекс ВПЗ (#customfield_10618-val)
    const cfIndex = document.querySelector('#customfield_10618-val');
    if (cfIndex) {
      const fromCf = extractPostIndex(cfIndex.textContent);
      if (fromCf) return fromCf;
    }

    // 2. Блок AD Info (рядок "Індекс:")
    const adInfo = document.querySelector('#ad-info-content');
    if (adInfo) {
      const rows = adInfo.querySelectorAll('tr');
      for (let i = 0; i < rows.length; i++) {
        const label = rows[i].cells[0]?.textContent?.trim();
        if (label === 'Індекс:') {
          const fromAd = extractPostIndex(rows[i].cells[1]?.textContent);
          if (fromAd) return fromAd;
        }
      }
    }

    // 3. Поле заявника (#reporter-val)
    const reporterVal = document.querySelector('#reporter-val');
    if (reporterVal) {
      const relEl = reporterVal.querySelector('[rel]');
      if (relEl) {
        const fromRel = extractPostIndex(relEl.getAttribute('rel'));
        if (fromRel) return fromRel;
      }
      const fromReporterText = extractPostIndex(reporterVal.textContent);
      if (fromReporterText) return fromReporterText;
    }

    return '';
  }

  async function fetchIssuePostIndex(issueKey) {
    if (issueIndexCache.has(issueKey)) return issueIndexCache.get(issueKey);
    try {
      const resp = await fetch(`/rest/api/2/issue/${issueKey}?fields=customfield_10618,reporter,customfield_10801`);
      if (!resp.ok) return '';
      const issue = await resp.json();
      const fields = issue.fields || {};

      let postIndex = extractPostIndex(fields.customfield_10618);
      if (!postIndex && fields.reporter) {
        postIndex = extractPostIndex(fields.reporter.name) || extractPostIndex(fields.reporter.displayName);
      }
      if (!postIndex && fields.customfield_10801) {
        try {
          const parsed = typeof fields.customfield_10801 === 'string'
            ? JSON.parse(fields.customfield_10801)
            : fields.customfield_10801;
          postIndex = extractPostIndex(parsed?.postindex);
        } catch (_) {
          // ігноруємо невалідний JSON
        }
      }

      if (postIndex) {
        issueIndexCache.set(issueKey, postIndex);
      }
      return postIndex;
    } catch (_) {
      return '';
    }
  }

  function renderIssueBanner(info) {
    let banner = document.getElementById(NF_CONFIG.bannerId);
    const modeClass = info.isNewFront ? 'jira-ai-nf-issue-banner--new' : 'jira-ai-nf-issue-banner--arm';

    const labelText = info.isNewFront ? 'Новий фронт' : 'АРМ ВЗ';
    const icon = info.isNewFront ? '🟢' : '🟠';
    let detailHtml = '';
    if (info.isNewFront) {
      detailHtml = info.plannedDate
        ? ` • Дата черги: <strong>${info.plannedDate}</strong>`
        : '';
    } else {
      detailHtml = info.plannedDate
        ? ` • Плановий перехід на Новий фронт: <strong>${info.plannedDate}</strong>`
        : ' • Дата планового переходу не вказана';
    }

    const html = `
      <span class="jira-ai-nf-issue-banner-icon">${icon}</span>
      <span class="jira-ai-nf-issue-banner-text">
        <strong>${labelText}</strong> (ВПЗ ${info.index})${detailHtml}
      </span>
    `;

    if (banner) {
      banner.className = `jira-ai-nf-issue-banner ${modeClass}`;
      banner.innerHTML = html;
      return;
    }

    banner = document.createElement('div');
    banner.id = NF_CONFIG.bannerId;
    banner.className = `jira-ai-nf-issue-banner ${modeClass}`;
    banner.innerHTML = html;

    const target =
      document.querySelector('#stalker .aui-page-header-main') ||
      document.querySelector('#stalker') ||
      document.querySelector('#descriptionmodule') ||
      document.querySelector('.issue-header');

    if (target && target.parentNode) {
      if (target.matches('.aui-page-header-main')) {
        target.appendChild(banner);
      } else {
        target.parentNode.insertBefore(banner, target);
      }
    }
  }

  async function processCurrentIssue() {
    if (!enabled || Object.keys(newFrontMap).length === 0) {
      removeIssueBanner();
      return;
    }

    const issueKey = getCurrentIssueKey();
    if (!issueKey) {
      removeIssueBanner();
      return;
    }

    let postIndex = extractIssuePostIndexFromDom();
    if (!postIndex && currentIssueFetchKey !== issueKey) {
      currentIssueFetchKey = issueKey;
      postIndex = await fetchIssuePostIndex(issueKey);
      // Якщо користувач уже перейшов на іншу заявку під час запиту — пропускаємо
      if (getCurrentIssueKey() !== issueKey) return;
    }

    const info = getEntryByIndex(postIndex);
    if (!info) {
      removeIssueBanner();
      return;
    }

    renderIssueBanner(info);
  }

  function refreshAll() {
    markQueueRows();
    processCurrentIssue();
  }

  function loadStateAndRun() {
    if (!isContextValid()) return;
    chrome.storage.local.get({
      enableNewFrontBadge: true,
      cachedNewFrontMap: {},
      newFrontCsvUrl: NF_CONFIG.defaultCsvUrl
    }, (items) => {
      if (!isContextValid()) return;
      enabled = items.enableNewFrontBadge !== false;
      newFrontMap = items.cachedNewFrontMap || {};

      if (enabled && Object.keys(newFrontMap).length === 0 && !requestedInitialSync) {
        requestedInitialSync = true;
        try {
          chrome.runtime.sendMessage({ action: 'refreshNewFrontCache' }, () => {
            // Ігноруємо помилку каналу, якщо фоновий воркер оновлюється
            void chrome.runtime.lastError;
          });
        } catch (_) {
          // ігноруємо
        }
      }

      refreshAll();
    });
  }

  function init() {
    loadStateAndRun();

    if (isContextValid() && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        let shouldRefresh = false;
        if (changes.enableNewFrontBadge) {
          enabled = changes.enableNewFrontBadge.newValue !== false;
          shouldRefresh = true;
        }
        if (changes.cachedNewFrontMap) {
          newFrontMap = changes.cachedNewFrontMap.newValue || {};
          shouldRefresh = true;
        }
        if (shouldRefresh) {
          refreshAll();
        }
      });
    }

    let domTimer = null;
    const observer = new MutationObserver((mutations) => {
      if (!enabled || Object.keys(newFrontMap).length === 0) return;
      const relevant = mutations.some(m =>
        Array.from(m.addedNodes).some(n => {
          if (n.nodeType !== 1) return false;
          return (
            n.matches?.('tr, tbody, table, #stalker, #reporter-val, #customfield_10618-val, #ad-info-content') ||
            n.querySelector?.('tr[data-issue-key], tr[data-testid^="issue-table--row-"], #reporter-val, #customfield_10618-val')
          );
        })
      );
      if (!relevant) return;

      clearTimeout(domTimer);
      domTimer = setTimeout(refreshAll, 300);
    });

    const targetNode = document.querySelector('#content, #main') || document.body;
    if (targetNode) {
      observer.observe(targetNode, { childList: true, subtree: true });
    }

    let lastUrl = location.href;
    const onUrlChange = () => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        currentIssueFetchKey = null;
        setTimeout(refreshAll, 500);
      }
    };

    window.addEventListener('popstate', onUrlChange);
    window.addEventListener('jira-ai-locationchange', onUrlChange);

    const titleEl = document.querySelector('title');
    if (titleEl) {
      new MutationObserver(onUrlChange).observe(titleEl, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
