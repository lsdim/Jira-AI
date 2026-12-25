// background.js

const ALARM_NAME = 'refreshSheetsCache';
const DEFAULT_NEW_FRONT_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSXqGQGGayPzNjjBM0xIaC99ZEHZj4FmHVoTHStqZ98U1EWVWoX8T7ZwAl_39YOCwfy-1748Sqn2WdU/pub?gid=121663815&single=true&output=csv';

// Ініціалізація при встановленні
chrome.runtime.onInstalled.addListener(() => {
  setupAlarm();
  updateCache();
  updateServicesCache();
  updateNewFrontCache();
});

// Ініціалізація при старті браузера
chrome.runtime.onStartup.addListener(() => {
  setupAlarm();
  updateServicesCache();
  updateNewFrontCache();
});

// Налаштування будильника на кожні 60 хвилин
function setupAlarm() {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 60 });
}

// Слухаємо будильник
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    updateCache();
    updateServicesCache();
    updateNewFrontCache();
  }
});

// Функція для парсингу посилання (копія з sheets.js для автономності)
function parseSheetUrl(url) {
  if (!url) return null;
  const idMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const gidMatch = url.match(/gid=([0-9]+)/);
  return { id: idMatch ? idMatch[1] : null, gid: gidMatch ? gidMatch[1] : "0" };
}

// Основна функція оновлення кешу
async function updateCache() {
  const storage = await chrome.storage.local.get('sheetsUrl');
  if (!storage.sheetsUrl) return;

  console.log('Background: Початок оновлення кешу...');
  
  let csvUrl = '';
  if (storage.sheetsUrl.includes('output=csv')) {
    csvUrl = storage.sheetsUrl;
  } else {
    const parsed = parseSheetUrl(storage.sheetsUrl);
    if (!parsed || !parsed.id) return;
    csvUrl = `https://docs.google.com/spreadsheets/d/${parsed.id}/export?format=csv&gid=${parsed.gid}`;
  }

  try {
    const response = await fetch(csvUrl);
    if (response.ok) {
      const text = await response.text();
      // Зберігаємо сирий текст CSV в сховище
      await chrome.storage.local.set({ 
        cachedCsvText: text,
        lastCacheUpdate: Date.now()
      });
      console.log('Background: Кеш оновлено успішно.');
    }
  } catch (e) {
    console.error('Background: Помилка оновлення кешу:', e);
  }
}

// Парсинг переліку сервісів з CSV (беремо першу непусту колонку кожного рядка)
function parseServicesFromCsv(csvText) {
  if (!csvText) return [];
  const lines = csvText.split(/\r?\n/);
  const services = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Витягуємо перше поле CSV з урахуванням лапок
    let firstCell = '';
    if (line.startsWith('"')) {
      let endIdx = 1;
      while (endIdx < line.length) {
        if (line[endIdx] === '"') {
          if (line[endIdx + 1] === '"') {
            firstCell += '"';
            endIdx += 2;
            continue;
          }
          break;
        }
        firstCell += line[endIdx];
        endIdx++;
      }
    } else {
      const commaIdx = line.indexOf(',');
      const semiIdx = line.indexOf(';');
      let sepIdx = -1;
      if (commaIdx !== -1 && semiIdx !== -1) sepIdx = Math.min(commaIdx, semiIdx);
      else sepIdx = Math.max(commaIdx, semiIdx);
      firstCell = sepIdx !== -1 ? line.slice(0, sepIdx) : line;
    }

    const cleaned = firstCell.trim();
    if (!cleaned) continue;

    // Пропускаємо можливий заголовок таблиці в першому рядку
    if (i === 0 && /^(сервіс|сервіси|service|services|назва)$/i.test(cleaned)) {
      continue;
    }

    services.push(cleaned);
  }

  return Array.from(new Set(services));
}

function buildCsvUrl(rawUrl) {
  if (!rawUrl) return '';
  if (rawUrl.includes('output=csv') || rawUrl.includes('format=csv')) {
    return rawUrl;
  }
  const parsed = parseSheetUrl(rawUrl);
  if (!parsed || !parsed.id) return '';
  return `https://docs.google.com/spreadsheets/d/${parsed.id}/export?format=csv&gid=${parsed.gid}`;
}

// Оновлення кешу доступних сервісів із Google Таблиці
async function updateServicesCache() {
  const storage = await chrome.storage.local.get({ servicesCsvUrl: '' });
  const targetUrl = (storage.servicesCsvUrl || '').trim();
  if (!targetUrl) {
    await chrome.storage.local.set({
      cachedAllowedServices: [],
      lastServicesCacheUpdate: 0,
      servicesCacheError: ''
    });
    return { ok: false, error: 'Не вказано посилання на Google Таблицю сервісів' };
  }
  const csvUrl = buildCsvUrl(targetUrl);
  if (!csvUrl) return { ok: false, error: 'Некоректний URL таблиці сервісів' };

  try {
    const response = await fetch(csvUrl, { cache: 'no-store' });
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` };
    }
    const text = await response.text();
    const services = parseServicesFromCsv(text);
    if (services.length === 0) {
      return { ok: false, error: 'У таблиці не знайдено жодного сервісу' };
    }

    await chrome.storage.local.set({
      cachedAllowedServices: services,
      cachedServicesCsvText: text,
      lastServicesCacheUpdate: Date.now(),
      servicesCacheError: ''
    });
    console.log(`Background: Кеш сервісів оновлено (${services.length} шт.).`);
    return { ok: true, count: services.length, services };
  } catch (e) {
    console.error('Background: Помилка оновлення кешу сервісів:', e);
    await chrome.storage.local.set({ servicesCacheError: e.message || 'Помилка завантаження' });
    return { ok: false, error: e.message || 'Помилка завантаження' };
  }
}

// Повноцінний парсер рядків CSV (з урахуванням лапок та переносів рядків усередині полів)
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (csvText[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function normalizeNfDate(rawDate) {
  const match = String(rawDate || '').trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!match) return '';
  const dd = match[1].padStart(2, '0');
  const mm = match[2].padStart(2, '0');
  return `${dd}.${mm}.${match[3]}`;
}

function normalizePostIndex(raw) {
  const cleaned = String(raw || '').trim();
  if (/^\d{4,5}$/.test(cleaned)) {
    return cleaned.padStart(5, '0');
  }
  return '';
}

// Парсинг таблиці переходу ВПЗ на Новий фронт
// Формат запису в мапі: { [index]: [isNewFront (1|0), plannedDate ('DD.MM.YYYY' | '')] }
function parseNewFrontFromCsv(csvText) {
  if (!csvText) return { map: {}, stats: { total: 0, newFront: 0, armVz: 0 } };
  const rows = parseCsvRows(csvText.replace(/^\uFEFF/, ''));
  if (rows.length === 0) return { map: {}, stats: { total: 0, newFront: 0, armVz: 0 } };

  // Знаходимо рядок заголовків (де є "Індекс") та рядок дат черг
  let headerRowIdx = -1;
  let dateRowIdx = -1;
  let indexCol = 4; // За замовчуванням 5-й стовпчик (0-based: 4)
  let launchedCol = -1;

  const scanLimit = Math.min(rows.length, 15);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r];
    if (headerRowIdx === -1) {
      const foundIdx = row.findIndex(cell => /^індекс$/i.test(String(cell || '').trim()));
      if (foundIdx !== -1) {
        headerRowIdx = r;
        indexCol = foundIdx;
        launchedCol = row.findIndex(cell => /нф\s*вже\s*запустили/i.test(String(cell || '').trim()));
      }
    }
    if (dateRowIdx === -1) {
      const dateCount = row.filter(cell => /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(String(cell || '').trim())).length;
      if (dateCount >= 2) {
        dateRowIdx = r;
      }
    }
  }

  // Визначаємо колонки черг і відповідні дати переходу
  const queueCols = [];
  const headerRow = headerRowIdx !== -1 ? rows[headerRowIdx] : [];
  const dateRow = dateRowIdx !== -1 ? rows[dateRowIdx] : [];
  const maxCols = Math.max(headerRow.length, dateRow.length);

  for (let c = 0; c < maxCols; c++) {
    const headerVal = String(headerRow[c] || '').trim();
    const dateVal = normalizeNfDate(dateRow[c]);
    if (/черга/i.test(headerVal) || (dateVal && !/навчання/i.test(headerVal))) {
      queueCols.push({ col: c, date: dateVal });
    }
  }

  const dataStartRow = headerRowIdx !== -1 ? headerRowIdx + 1 : (dateRowIdx !== -1 ? dateRowIdx + 1 : 0);
  const map = {};
  let newFront = 0;
  let armVz = 0;

  for (let r = dataStartRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length <= indexCol) continue;

    const postIndex = normalizePostIndex(row[indexCol]);
    if (!postIndex) continue;

    let plannedDate = '';
    for (let q = 0; q < queueCols.length; q++) {
      const { col, date } = queueCols[q];
      const cellVal = String(row[col] || '').trim();
      if (/^(так|yes|1|\+|✓)$/i.test(cellVal)) {
        if (date) {
          plannedDate = date;
          break;
        }
      }
    }

    const launchedVal = launchedCol !== -1 ? String(row[launchedCol] || '').trim() : '';
    const isNewFront = /^(так|yes|1|\+|✓)$/i.test(launchedVal) ? 1 : 0;

    // Якщо рядок дублюється, не затираємо статус "Новий фронт" старим
    const prev = map[postIndex];
    if (!prev || (isNewFront === 1 && prev[0] === 0)) {
      map[postIndex] = [isNewFront, plannedDate || (prev ? prev[1] : '')];
    } else if (!prev[1] && plannedDate) {
      map[postIndex] = [prev[0], plannedDate];
    }
  }

  const keys = Object.keys(map);
  for (let i = 0; i < keys.length; i++) {
    if (map[keys[i]][0] === 1) newFront++;
    else armVz++;
  }

  return {
    map,
    stats: {
      total: keys.length,
      newFront,
      armVz
    }
  };
}

// Оновлення кешу ВПЗ (Новий фронт / АРМ ВЗ) із Google Таблиці
async function updateNewFrontCache() {
  const storage = await chrome.storage.local.get({ newFrontCsvUrl: DEFAULT_NEW_FRONT_CSV_URL });
  const targetUrl = (storage.newFrontCsvUrl || DEFAULT_NEW_FRONT_CSV_URL).trim();
  const csvUrl = buildCsvUrl(targetUrl);
  if (!csvUrl) {
    await chrome.storage.local.set({ newFrontCacheError: 'Некоректний URL таблиці НФ / АРМ ВЗ' });
    return { ok: false, error: 'Некоректний URL таблиці НФ / АРМ ВЗ' };
  }

  try {
    const response = await fetch(csvUrl, { cache: 'no-store' });
    if (!response.ok) {
      const errMsg = `HTTP ${response.status}`;
      await chrome.storage.local.set({ newFrontCacheError: errMsg });
      return { ok: false, error: errMsg };
    }
    const text = await response.text();
    const { map, stats } = parseNewFrontFromCsv(text);
    if (stats.total === 0) {
      const errMsg = 'У таблиці не знайдено жодного індексу ВПЗ';
      await chrome.storage.local.set({ newFrontCacheError: errMsg });
      return { ok: false, error: errMsg };
    }

    await chrome.storage.local.set({
      cachedNewFrontMap: map,
      cachedNewFrontStats: stats,
      lastNewFrontCacheUpdate: Date.now(),
      newFrontCacheError: ''
    });
    console.log(`Background: Кеш НФ/АРМ оновлено (Всього: ${stats.total}, НФ: ${stats.newFront}, АРМ: ${stats.armVz}).`);
    return { ok: true, stats };
  } catch (e) {
    const errMsg = e.message || 'Помилка завантаження';
    console.error('Background: Помилка оновлення кешу НФ/АРМ:', e);
    await chrome.storage.local.set({ newFrontCacheError: errMsg });
    return { ok: false, error: errMsg };
  }
}

// Слухаємо зміни в налаштуваннях (якщо змінили URL - відразу оновлюємо)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.sheetsUrl) {
    updateCache();
  }
  if (changes.servicesCsvUrl || (changes.enableServiceValidation && changes.enableServiceValidation.newValue === true)) {
    updateServicesCache();
  }
  if (changes.newFrontCsvUrl || (changes.enableNewFrontBadge && changes.enableNewFrontBadge.newValue === true)) {
    updateNewFrontCache();
  }
});

// Запит на примусове оновлення зі сторінки параметрів
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.action === 'refreshServicesCache') {
    updateServicesCache().then(sendResponse);
    return true;
  }
  if (msg?.action === 'refreshNewFrontCache') {
    updateNewFrontCache().then(sendResponse);
    return true;
  }
  if (msg?.action === 'fetchTacticalRmmJson') {
    const url = String(msg.url || '');
    const allowedPrefix = 'https://api.50-tactical-rmm-a.ukrposhta.loc/ukrposhta/dashboards/public/vpz-pc-availability/data/';
    if (!url.startsWith(allowedPrefix)) {
      sendResponse({ ok: false, error: 'Недозволений URL Tactical RMM API' });
      return false;
    }
    const originPattern = 'https://api.50-tactical-rmm-a.ukrposhta.loc/*';
    const doFetch = () => {
      fetch(url, { cache: 'no-store' })
        .then(async (resp) => {
          if (!resp.ok) {
            sendResponse({ ok: false, error: `HTTP ${resp.status}` });
            return;
          }
          const data = await resp.json();
          sendResponse({ ok: true, data });
        })
        .catch((err) => {
          const msgText = err?.message || 'Помилка запиту до Tactical RMM API';
          sendResponse({ ok: false, error: msgText, needsPermission: /networkerror|failed to fetch|cors/i.test(msgText) });
        });
    };

    if (chrome.permissions?.contains) {
      chrome.permissions.contains({ origins: [originPattern] }, (granted) => {
        if (!granted) {
          sendResponse({
            ok: false,
            needsPermission: true,
            error: 'Не надано дозвіл на доступ до api.50-tactical-rmm-a.ukrposhta.loc. Надайте доступ у about:addons → Jira AI Helper → Дозволи.'
          });
          return;
        }
        doFetch();
      });
    } else {
      doFetch();
    }
    return true;
  }
  if (msg?.action === 'checkZabbixVpz') {
    checkZabbixVpz(msg.postIndex, msg.daysHistory || 7).then(sendResponse);
    return true;
  }
});

const DEFAULT_ZABBIX_URL = 'http://10.255.122.161/zabbix/api_jsonrpc.php';

async function zabbixRpcCall(url, token, method, params, reqId = 1) {
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json-rpc'
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method,
      params,
      auth: token,
      id: reqId
    }),
    cache: 'no-store'
  });
  if (!resp.ok) {
    throw new Error(`Zabbix HTTP ${resp.status}`);
  }
  const data = await resp.json();
  if (data?.error) {
    throw new Error(data.error.data || data.error.message || 'Zabbix API error');
  }
  return data?.result;
}

async function checkZabbixVpz(postIndex, daysHistory = 7) {
  const cleanIndex = String(postIndex || '').trim();
  if (!cleanIndex) {
    return { ok: false, error: 'Не вказано індекс ВПЗ' };
  }

  const storage = await chrome.storage.local.get({
    zabbixUrl: DEFAULT_ZABBIX_URL,
    zabbixToken: ''
  });
  const zabbixUrl = (storage.zabbixUrl || DEFAULT_ZABBIX_URL).trim();
  const zabbixToken = (storage.zabbixToken || '').trim();

  if (!zabbixToken) {
    return { ok: false, skipped: true, reason: 'no_token' };
  }

  // Перевіряємо дозвіл на домен Zabbix (актуально для Firefox MV3)
  try {
    const u = new URL(zabbixUrl);
    const originPattern = `${u.origin}/*`;
    if (chrome.permissions?.contains) {
      const granted = await new Promise((resolve) => {
        chrome.permissions.contains({ origins: [originPattern] }, resolve);
      });
      if (!granted) {
        return {
          ok: false,
          needsPermission: true,
          error: `Не надано дозвіл на доступ до ${u.origin}. Увімкніть його в about:addons → Jira AI Helper → Дозволи.`
        };
      }
    }
  } catch (_) {
    return { ok: false, error: 'Некоректний URL Zabbix API' };
  }

  try {
    const hosts = await zabbixRpcCall(zabbixUrl, zabbixToken, 'host.get', {
      search: { name: cleanIndex },
      output: ['hostid', 'host', 'name', 'status'],
      selectInterfaces: ['ip', 'dns', 'type'],
      selectGroups: ['name']
    }, 1) || [];

    if (hosts.length === 0) {
      return { ok: false, notFound: true, error: `Хост для ВПЗ ${cleanIndex} не знайдено у Zabbix` };
    }

    hosts.sort((a, b) => {
      const aWan = /-WAN/i.test(a.name || '') ? 0 : 1;
      const bWan = /-WAN/i.test(b.name || '') ? 0 : 1;
      if (aWan !== bWan) return aWan - bWan;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    const host = hosts[0];
    const hostid = host.hostid;
    const hostname = host.name || host.host;
    const wanIp = (host.interfaces || []).find(i => i.ip)?.ip || '';

    const timeFrom = Math.floor(Date.now() / 1000) - Math.max(1, Number(daysHistory) || 7) * 86400;

    const [items, triggers, events] = await Promise.all([
      zabbixRpcCall(zabbixUrl, zabbixToken, 'item.get', {
        hostids: hostid,
        output: ['itemid', 'name', 'key_', 'lastvalue', 'lastclock']
      }, 2).then(r => r || []),
      zabbixRpcCall(zabbixUrl, zabbixToken, 'trigger.get', {
        hostids: hostid,
        output: ['triggerid', 'description', 'priority', 'value', 'lastchange'],
        expandDescription: 1
      }, 3).then(r => r || []),
      zabbixRpcCall(zabbixUrl, zabbixToken, 'event.get', {
        hostids: hostid,
        output: ['eventid', 'name', 'value', 'clock', 'severity'],
        time_from: timeFrom,
        sortfield: ['clock', 'eventid'],
        sortorder: 'ASC',
        limit: 200
      }, 4).then(r => r || [])
    ]);

    let pingVal = null;
    let lossVal = null;
    let rttVal = null;
    let uptimeSec = null;
    let vlan30Ip = '';
    let vlan30Name = '';

    for (const it of items) {
      const k = it.key_ || '';
      const val = String(it.lastvalue ?? '').trim();

      if (k.startsWith('icmpping[') && !k.includes('TUN') && !k.includes('ISP')) {
        pingVal = val;
      } else if (k.includes('icmppingloss')) {
        lossVal = val;
      } else if (k.includes('icmppingsec')) {
        rttVal = val;
      } else if (k.includes('system.uptime') && val) {
        const sec = parseInt(val, 10);
        if (!Number.isNaN(sec) && sec > 0) uptimeSec = sec;
      } else if (k.includes('ipv4.if.name')) {
        const ipMatch = k.match(/\[([\d.]+)\]/);
        if (ipMatch && ipMatch[1].startsWith('10.') && /^(vlanif30|vlan30)$/i.test(val)) {
          vlan30Ip = ipMatch[1];
          vlan30Name = val;
        }
      }
    }

    const isOnline = pingVal === '1';
    const lossPercent = lossVal !== null && lossVal !== '' && !Number.isNaN(Number(lossVal)) ? Number(lossVal) : null;
    const rttMs = rttVal !== null && rttVal !== '' && !Number.isNaN(Number(rttVal)) ? Math.round(Number(rttVal) * 1000 * 10) / 10 : null;

    // Тривалість поточного стану за тригером ICMP ping
    let statusSinceSec = null;
    let statusDurationSec = null;
    const nowSec = Math.floor(Date.now() / 1000);
    for (const t of triggers) {
      if (String(t.description || '').includes('не відповідає на ICMP ping')) {
        const lc = parseInt(t.lastchange || '0', 10);
        if (lc > 0 && nowSec >= lc) {
          statusSinceSec = lc;
          statusDurationSec = nowSec - lc;
        }
        break;
      }
    }

    // Парсимо події відключень (аналогічно zabbix_service.py)
    const connEvents = events.filter(e => {
      const n = String(e.name || '').toLowerCase();
      return n.includes('icmp') || n.includes('ping') || n.includes('isp') || n.includes('3g');
    });

    const outages = [];
    const activeMap = new Map();
    for (const e of connEvents) {
      const name = String(e.name || '');
      const val = String(e.value || '');
      const clock = parseInt(e.clock || '0', 10);
      if (!clock) continue;

      if (val === '1') {
        activeMap.set(name, { name, startSec: clock });
      } else if (val === '0' && activeMap.has(name)) {
        const prob = activeMap.get(name);
        activeMap.delete(name);
        outages.push({
          name,
          startIso: new Date(prob.startSec * 1000).toISOString(),
          endIso: new Date(clock * 1000).toISOString(),
          durationSec: Math.max(0, clock - prob.startSec),
          isActive: false
        });
      }
    }

    for (const prob of activeMap.values()) {
      outages.push({
        name: prob.name,
        startIso: new Date(prob.startSec * 1000).toISOString(),
        endIso: null,
        durationSec: Math.max(0, nowSec - prob.startSec),
        isActive: true
      });
    }

    outages.sort((a, b) => new Date(b.startIso).getTime() - new Date(a.startIso).getTime());

    return {
      ok: true,
      data: {
        hostid,
        hostname,
        wanIp,
        routerIp: vlan30Ip || wanIp,
        routerIfName: vlan30Name || (wanIp ? 'WAN' : ''),
        isOnline,
        lossPercent,
        rttMs,
        uptimeSec,
        statusSinceIso: statusSinceSec ? new Date(statusSinceSec * 1000).toISOString() : '',
        statusDurationSec,
        outages
      }
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Помилка запиту до Zabbix' };
  }
}