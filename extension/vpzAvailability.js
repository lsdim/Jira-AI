// extension/vpzAvailability.js
// Перевірка наявності інтернету на ВПЗ та доступності ПК через Tactical RMM API у відкритій заявці

(function () {
  'use strict';

  const API_BASE = 'https://api.50-tactical-rmm-a.ukrposhta.loc/ukrposhta/dashboards/public/vpz-pc-availability/data';
  const PC_NAME_REGEX = /(?<![a-zA-Z0-9-])\b\d{2}-\d{5}-\d{6}\b(?![a-zA-Z0-9-])/g;
  const WRAPPER_ID = 'jira-ai-vpz-check-wrapper';
  const BTN_ID = 'jira-ai-vpz-check-btn';
  const PANEL_ID = 'jira-ai-vpz-check-panel';

  let enabled = true;
  let rmmBaseUrl = 'https://50-tactical-rmm-a.ukrposhta.loc/c/';
  let lastIssueKey = null;

  // Короткий кеш відповідей region_states / region_total (60 секунд)
  const apiCache = new Map();

  function isContextValid() {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function extractPostIndex(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    const exact = str.match(/^(\d{5})$/);
    if (exact) return exact[1];
    const start = str.match(/^(\d{5})(?:\s|$|[-–—,.])/);
    if (start) return start[1];
    const any = str.match(/(?<!\d)(\d{5})(?!\d)/);
    return any ? any[1] : '';
  }

  function extractPcNames(text) {
    if (!text) return [];
    PC_NAME_REGEX.lastIndex = 0;
    const matches = String(text).match(PC_NAME_REGEX) || [];
    return Array.from(new Set(matches));
  }

  function formatDuration(totalSeconds) {
    const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
    if (sec < 60) return `${sec}с`;
    const days = Math.floor(sec / 86400);
    const hours = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const parts = [];
    if (days > 0) parts.push(`${days}д`);
    if (hours > 0) parts.push(`${hours}г`);
    if (days === 0 && mins > 0) parts.push(`${mins}хв`);
    return parts.join(' ') || '0хв';
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatRelativeTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'щойно';
    return `${formatDuration(diffSec)} тому`;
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

  function getCached(key, ttlMs) {
    const entry = apiCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > ttlMs) {
      apiCache.delete(key);
      return null;
    }
    return entry.data;
  }

  function setCached(key, data) {
    apiCache.set(key, { ts: Date.now(), data });
  }

  async function fetchRmmJson(endpointPath, params = {}, ttlMs = 0) {
    const qs = new URLSearchParams(params).toString();
    const url = `${API_BASE}/${endpointPath}/${qs ? `?${qs}` : ''}`;

    if (ttlMs > 0) {
      const cached = getCached(url, ttlMs);
      if (cached) return cached;
    }

    const data = await new Promise((resolve, reject) => {
      if (!isContextValid()) {
        reject(new Error('Контекст розширення оновлено. Перезавантажте сторінку.'));
        return;
      }
      chrome.runtime.sendMessage({ action: 'fetchTacticalRmmJson', url }, (resp) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message || 'Помилка зв’язку з фоновим скриптом'));
          return;
        }
        if (!resp?.ok) {
          reject(new Error(resp?.error || 'Не вдалося отримати дані від Tactical RMM'));
          return;
        }
        resolve(resp.data);
      });
    });

    if (ttlMs > 0) setCached(url, data);
    return data;
  }

  async function getIssueContext(issueKey) {
    // 1. Збираємо базові дані з Jira REST API (область, індекс, дата створення, опис, заявник)
    const resp = await fetch(
      `/rest/api/2/issue/${issueKey}?fields=customfield_10802,customfield_10618,customfield_10801,reporter,created,description`
    );
    if (!resp.ok) {
      throw new Error(`Не вдалося отримати дані заявки ${issueKey} (HTTP ${resp.status})`);
    }
    const issue = await resp.json();
    const fields = issue.fields || {};

    let oblast = String(fields.customfield_10802 || '').trim();
    if (!oblast) {
      const oblastEl = document.querySelector('#customfield_10802-val');
      if (oblastEl) oblast = oblastEl.textContent.trim();
    }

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
    if (!postIndex) {
      const cfEl = document.querySelector('#customfield_10618-val');
      if (cfEl) postIndex = extractPostIndex(cfEl.textContent);
    }

    const descriptionElText = document.querySelector('#description-val')?.innerText || '';
    const pcNames = extractPcNames(`${fields.description || ''}\n${descriptionElText}`);

    // Якщо індекс ВПЗ не знайдено окремим полем, спробуємо витягнути його з імені ПК (XX-XXXXX-XXXXXX)
    if (!postIndex && pcNames.length > 0) {
      const m = pcNames[0].match(/^\d{2}-(\d{5})-\d{6}$/);
      if (m) postIndex = m[1];
    }

    return {
      issueKey,
      oblast,
      postIndex,
      createdAt: fields.created || '',
      pcNames
    };
  }

  function resolveStateAtCreated(createdIso, timelineRows, outageRows) {
    if (!createdIso) {
      return { status: 'unknown', label: 'Дата створення невідома', detail: '' };
    }
    const createdMs = new Date(createdIso).getTime();
    if (Number.isNaN(createdMs)) {
      return { status: 'unknown', label: 'Некоректна дата створення', detail: '' };
    }

    // 1. Спочатку перевіряємо журнал відключень (outages) — він дає найточніші межі початку/кінця
    const outages = Array.isArray(outageRows) ? outageRows : [];
    const matchedOutage = outages.find(o => {
      const startMs = o?.started_at ? new Date(o.started_at).getTime() : NaN;
      const endMs = o?.ended_at ? new Date(o.ended_at).getTime() : Date.now();
      return !Number.isNaN(startMs) && createdMs >= startMs && createdMs <= endMs;
    });

    if (matchedOutage) {
      const endText = matchedOutage.ongoing ? 'триває досі' : formatDateTime(matchedOutage.ended_at);
      return {
        status: 'offline',
        label: 'Офлайн у момент подачі',
        detail: `Відключення: ${formatDateTime(matchedOutage.started_at)} → ${endText} (${formatDuration(matchedOutage.seconds)})`
      };
    }

    // 2. Перевіряємо таймлайн станів (online / offline / unknown)
    const intervals = Array.isArray(timelineRows) ? timelineRows : [];
    const matchedInterval = intervals.find(seg => {
      const startMs = seg?.start ? new Date(seg.start).getTime() : NaN;
      const endMs = seg?.end ? new Date(seg.end).getTime() : NaN;
      return !Number.isNaN(startMs) && !Number.isNaN(endMs) && createdMs >= startMs && createdMs <= endMs;
    });

    if (matchedInterval) {
      const st = String(matchedInterval.state || '').toLowerCase();
      if (st === 'online') {
        return {
          status: 'online',
          label: 'Онлайн у момент подачі',
          detail: `Період онлайн: ${formatDateTime(matchedInterval.start)} → ${formatDateTime(matchedInterval.end)}`
        };
      }
      if (st === 'offline') {
        return {
          status: 'offline',
          label: 'Офлайн у момент подачі',
          detail: `Період офлайн: ${formatDateTime(matchedInterval.start)} → ${formatDateTime(matchedInterval.end)}`
        };
      }
      return {
        status: 'unknown',
        label: 'Немає даних у момент подачі',
        detail: `У таймлайні статус "unknown" (${formatDateTime(matchedInterval.start)} → ${formatDateTime(matchedInterval.end)})`
      };
    }

    return {
      status: 'unknown',
      label: 'Немає даних у момент подачі',
      detail: 'Момент створення заявки не входить у доступний період історії Tactical RMM.'
    };
  }

  function renderCurrentStateBadge(stateRow) {
    const state = String(stateRow.state || '').toLowerCase();
    if (state === 'online') {
      return {
        cls: 'online',
        icon: '🟢',
        title: `Онлайн (${stateRow.pcs_on ?? 0}/${stateRow.pcs ?? 0} ПК)`
      };
    }
    if (state === 'long') {
      return {
        cls: 'long',
        icon: '🔥',
        title: `Тривалий офлайн (${stateRow.pcs_on ?? 0}/${stateRow.pcs ?? 0} ПК)`
      };
    }
    if (state === 'offline') {
      return {
        cls: 'offline',
        icon: '🔴',
        title: `Офлайн (${stateRow.pcs_on ?? 0}/${stateRow.pcs ?? 0} ПК)`
      };
    }
    return {
      cls: 'unknown',
      icon: '⚪',
      title: `Невідомо (${stateRow.pcs_on ?? 0}/${stateRow.pcs ?? 0} ПК)`
    };
  }

  function renderResultsPanel(panel, payload) {
    const { ctx, siteState, pcsRows, regionTotal, createdStatus } = payload;
    const badge = renderCurrentStateBadge(siteState);
    const pcs = Array.isArray(pcsRows) ? pcsRows : [];
    const descPcSet = new Set(ctx.pcNames);

    // Окремо виділяємо ПК, знайдені у полі Description
    let descPcsHtml = '';
    if (ctx.pcNames.length > 0) {
      const items = ctx.pcNames.map(pcName => {
        const found = pcs.find(p => String(p.hostname || '').toLowerCase() === pcName.toLowerCase());
        if (!found) {
          return `
            <div class="jira-ai-vpz-pc-row jira-ai-vpz-pc-row--highlight">
              <div class="jira-ai-vpz-pc-main">
                <span class="jira-ai-vpz-dot unknown"></span>
                <strong class="jira-ai-vpz-pc-name">${escapeHtml(pcName)}</strong>
                <span class="jira-ai-vpz-pc-meta">не знайдено в переліку ПК цього ВПЗ</span>
              </div>
              <a href="${escapeHtml(rmmBaseUrl + pcName + '.ukrposhta.loc')}" target="_blank" rel="noopener noreferrer" class="jira-ai-vpz-rmm-link" title="Відкрити у Tactical RMM">🖥️ RMM</a>
            </div>
          `;
        }
        const isOnline = Boolean(found.online);
        const rel = formatRelativeTime(found.last_seen);
        return `
          <div class="jira-ai-vpz-pc-row jira-ai-vpz-pc-row--highlight">
            <div class="jira-ai-vpz-pc-main">
              <span class="jira-ai-vpz-dot ${isOnline ? 'online' : 'offline'}"></span>
              <strong class="jira-ai-vpz-pc-name">${escapeHtml(found.hostname)}</strong>
              <span class="jira-ai-vpz-pc-meta">${isOnline ? 'онлайн' : 'офлайн'} • ${escapeHtml(formatDateTime(found.last_seen))}${rel ? ` (${escapeHtml(rel)})` : ''}</span>
            </div>
            <a href="${escapeHtml(rmmBaseUrl + found.hostname + '.ukrposhta.loc')}" target="_blank" rel="noopener noreferrer" class="jira-ai-vpz-rmm-link" title="Відкрити у Tactical RMM">🖥️ RMM</a>
          </div>
        `;
      }).join('');

      descPcsHtml = `
        <div class="jira-ai-vpz-section">
          <div class="jira-ai-vpz-section-title">ПК з опису заявки (${ctx.pcNames.length})</div>
          ${items}
        </div>
      `;
    }

    // Повний список ПК ВПЗ (онлайн — зверху)
    const sortedPcs = [...pcs].sort((a, b) => {
      if (Boolean(a.online) !== Boolean(b.online)) return a.online ? -1 : 1;
      return String(a.hostname || '').localeCompare(String(b.hostname || ''));
    });

    const allPcsHtml = sortedPcs.length > 0
      ? sortedPcs.map(p => {
          const isOnline = Boolean(p.online);
          const isFromDesc = descPcSet.has(p.hostname);
          const rel = formatRelativeTime(p.last_seen);
          return `
            <div class="jira-ai-vpz-pc-row ${isFromDesc ? 'jira-ai-vpz-pc-row--from-desc' : ''}">
              <div class="jira-ai-vpz-pc-main">
                <span class="jira-ai-vpz-dot ${isOnline ? 'online' : 'offline'}"></span>
                <span class="jira-ai-vpz-pc-name">${escapeHtml(p.hostname)}${isFromDesc ? ' <span class="jira-ai-vpz-tag">з опису</span>' : ''}</span>
                <span class="jira-ai-vpz-pc-meta">${isOnline ? 'онлайн' : 'офлайн'} • ${escapeHtml(formatDateTime(p.last_seen))}${rel ? ` (${escapeHtml(rel)})` : ''}</span>
              </div>
              <a href="${escapeHtml(rmmBaseUrl + p.hostname + '.ukrposhta.loc')}" target="_blank" rel="noopener noreferrer" class="jira-ai-vpz-rmm-link" title="Відкрити у Tactical RMM">🖥️ RMM</a>
            </div>
          `;
        }).join('')
      : '<div class="jira-ai-vpz-empty">Немає даних про ПК для цього ВПЗ.</div>';

    const createdIcon = createdStatus.status === 'online' ? '🟢' : (createdStatus.status === 'offline' ? '🔴' : '⚪');
    const regionLine = regionTotal
      ? `Область (${escapeHtml(regionTotal.oblast)}): <strong>${regionTotal.off}/${regionTotal.total}</strong> офлайн (${regionTotal.off_percent}%)${regionTotal.long ? `, тривалих: <strong>${regionTotal.long}</strong>` : ''}`
      : '';

    panel.innerHTML = `
      <div class="jira-ai-vpz-header">
        <div class="jira-ai-vpz-title">
          🌐 <strong>${escapeHtml(siteState.site)}</strong>
          <span class="jira-ai-vpz-meta-inline">${escapeHtml(siteState.oblast)} обл.</span>
        </div>
        <div class="jira-ai-vpz-header-actions">
          <button type="button" class="jira-ai-vpz-icon-btn" data-action="refresh" title="Оновити дані">🔄</button>
          <button type="button" class="jira-ai-vpz-icon-btn" data-action="close" title="Закрити">×</button>
        </div>
      </div>

      <div class="jira-ai-vpz-status-grid">
        <div class="jira-ai-vpz-status-card jira-ai-vpz-status-card--${badge.cls}">
          <div class="jira-ai-vpz-card-label">Зараз</div>
          <div class="jira-ai-vpz-card-value">${badge.icon} ${escapeHtml(badge.title)}</div>
          <div class="jira-ai-vpz-card-sub">
            З ${escapeHtml(formatDateTime(siteState.since))} (${escapeHtml(formatDuration(siteState.seconds))})
          </div>
        </div>

        <div class="jira-ai-vpz-status-card jira-ai-vpz-status-card--${createdStatus.status}">
          <div class="jira-ai-vpz-card-label">На момент подачі (${escapeHtml(formatDateTime(ctx.createdAt))})</div>
          <div class="jira-ai-vpz-card-value">${createdIcon} ${escapeHtml(createdStatus.label)}</div>
          ${createdStatus.detail ? `<div class="jira-ai-vpz-card-sub">${escapeHtml(createdStatus.detail)}</div>` : ''}
        </div>
      </div>

      ${descPcsHtml}

      <div class="jira-ai-vpz-section">
        <div class="jira-ai-vpz-section-title">Усі ПК ВПЗ (${sortedPcs.length})</div>
        <div class="jira-ai-vpz-pc-list">
          ${allPcsHtml}
        </div>
      </div>

      ${regionLine ? `<div class="jira-ai-vpz-footer">${regionLine}</div>` : ''}
    `;

    panel.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      panel.remove();
    });
    panel.querySelector('[data-action="refresh"]')?.addEventListener('click', () => {
      runAvailabilityCheck(true);
    });
  }

  function getOrCreatePanel() {
    let panel = document.getElementById(PANEL_ID);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = PANEL_ID;
      panel.className = 'jira-ai-vpz-panel';
      const wrapper = document.getElementById(WRAPPER_ID);
      if (wrapper && wrapper.parentNode) {
        wrapper.parentNode.insertBefore(panel, wrapper.nextSibling);
      }
    }
    return panel;
  }

  async function runAvailabilityCheck(forceRefresh = false) {
    const issueKey = getCurrentIssueKey();
    if (!issueKey) return;

    const btn = document.getElementById(BTN_ID);
    const panel = getOrCreatePanel();

    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Перевірка...';
    }
    panel.innerHTML = '<div class="jira-ai-vpz-loading">⏳ Отримання даних із Tactical RMM...</div>';

    try {
      const ctx = await getIssueContext(issueKey);
      if (!ctx.oblast) {
        throw new Error('У заявці не заповнено поле області (customfield_10802).');
      }
      if (!ctx.postIndex) {
        throw new Error('Не вдалося визначити індекс ВПЗ у заявці.');
      }

      const ttl = forceRefresh ? 0 : 60 * 1000;
      const [statesData, totalData] = await Promise.all([
        fetchRmmJson('states', { page: 'region', value: ctx.oblast }, ttl),
        fetchRmmJson('total', { page: 'region', value: ctx.oblast }, ttl).catch(() => null)
      ]);

      const stateRows = Array.isArray(statesData?.rows) ? statesData.rows : [];
      const siteState = stateRows.find(r => String(r.index || '').trim() === ctx.postIndex)
        || stateRows.find(r => String(r.site || '').startsWith(ctx.postIndex));

      if (!siteState) {
        throw new Error(`ВПЗ ${ctx.postIndex} не знайдено у Tactical RMM для області «${ctx.oblast}».`);
      }

      // Розраховуємо потрібне вікно історії c_days, щоб покрити момент подачі заявки
      let cDays = 30;
      if (ctx.createdAt) {
        const ageDays = Math.ceil((Date.now() - new Date(ctx.createdAt).getTime()) / 86400000);
        if (ageDays > 30) {
          cDays = Math.min(180, ageDays + 2);
        }
      }

      const siteParams = {
        page: 'site',
        value: siteState.site,
        c_days: String(cDays),
        c_hours: 'all'
      };

      const [pcsData, timelineData, outagesData] = await Promise.all([
        fetchRmmJson('pcs', siteParams, forceRefresh ? 0 : 30 * 1000),
        fetchRmmJson('timeline', siteParams, ttl).catch(() => ({ rows: [] })),
        fetchRmmJson('outages', siteParams, ttl).catch(() => ({ rows: [] }))
      ]);

      const createdStatus = resolveStateAtCreated(
        ctx.createdAt,
        timelineData?.rows || [],
        outagesData?.rows || []
      );

      renderResultsPanel(panel, {
        ctx,
        siteState,
        pcsRows: pcsData?.rows || [],
        regionTotal: totalData?.rows?.[0] || null,
        createdStatus
      });
    } catch (err) {
      panel.innerHTML = `
        <div class="jira-ai-vpz-error">
          <span>⚠️ ${escapeHtml(err?.message || 'Помилка перевірки')}</span>
          <button type="button" class="jira-ai-vpz-icon-btn" data-action="close" title="Закрити">×</button>
        </div>
      `;
      panel.querySelector('[data-action="close"]')?.addEventListener('click', () => panel.remove());
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🌐 Перевірити інтернет';
      }
    }
  }

  function removeUi() {
    document.getElementById(WRAPPER_ID)?.remove();
    document.getElementById(PANEL_ID)?.remove();
  }

  function injectCheckButton() {
    if (!enabled) {
      removeUi();
      return;
    }

    const issueKey = getCurrentIssueKey();
    if (!issueKey) {
      removeUi();
      lastIssueKey = null;
      return;
    }

    // При переході на іншу заявку закриваємо стару панель результатів
    if (lastIssueKey && lastIssueKey !== issueKey) {
      document.getElementById(PANEL_ID)?.remove();
    }
    lastIssueKey = issueKey;

    if (document.getElementById(WRAPPER_ID)) return;

    const target =
      document.querySelector('#stalker .aui-page-header-main') ||
      document.querySelector('#descriptionmodule .mod-content') ||
      document.querySelector('#stalker');
    if (!target) return;

    const wrapper = document.createElement('div');
    wrapper.id = WRAPPER_ID;
    wrapper.className = 'jira-ai-vpz-wrapper';

    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.className = 'aui-button jira-ai-vpz-check-btn';
    btn.textContent = '🌐 Перевірити інтернет';
    btn.title = 'Перевірити стан ВПЗ та ПК зараз і на момент подачі заявки (Tactical RMM)';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      runAvailabilityCheck(false);
    });

    wrapper.appendChild(btn);

    if (target.matches('#stalker .aui-page-header-main')) {
      target.appendChild(wrapper);
    } else if (target.parentNode) {
      target.parentNode.insertBefore(wrapper, target);
    }
  }

  function loadSettingsAndInit() {
    if (!isContextValid()) return;
    chrome.storage.local.get({
      enableVpzAvailability: true,
      tacticalRmmPrefix: 'https://50-tactical-rmm-a.ukrposhta.loc/c/'
    }, (items) => {
      if (!isContextValid()) return;
      enabled = items.enableVpzAvailability !== false;
      rmmBaseUrl = (items.tacticalRmmPrefix || 'https://50-tactical-rmm-a.ukrposhta.loc/c/').replace(/\/?$/, '/');
      injectCheckButton();
    });
  }

  function init() {
    loadSettingsAndInit();

    if (isContextValid() && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.enableVpzAvailability) {
          enabled = changes.enableVpzAvailability.newValue !== false;
          injectCheckButton();
        }
        if (changes.tacticalRmmPrefix) {
          rmmBaseUrl = (changes.tacticalRmmPrefix.newValue || 'https://50-tactical-rmm-a.ukrposhta.loc/c/').replace(/\/?$/, '/');
        }
      });
    }

    let domTimer = null;
    const observer = new MutationObserver((mutations) => {
      if (!enabled) return;
      const relevant = mutations.some(m =>
        Array.from(m.addedNodes).some(n =>
          n.nodeType === 1 && (n.matches?.('#stalker, #descriptionmodule, .aui-page-header-main') || n.querySelector?.('#stalker, #descriptionmodule'))
        )
      );
      if (!relevant) return;
      clearTimeout(domTimer);
      domTimer = setTimeout(injectCheckButton, 300);
    });

    const root = document.querySelector('#content, #main') || document.body;
    if (root) observer.observe(root, { childList: true, subtree: true });

    let lastUrl = location.href;
    const onUrlChange = () => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        setTimeout(injectCheckButton, 450);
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
