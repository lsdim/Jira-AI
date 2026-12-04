// background.js

const ALARM_NAME = 'refreshSheetsCache';

// Ініціалізація при встановленні
chrome.runtime.onInstalled.addListener(() => {
  setupAlarm();
  updateCache();
  updateServicesCache();
});

// Ініціалізація при старті браузера
chrome.runtime.onStartup.addListener(() => {
  setupAlarm();
  updateServicesCache();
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

// Слухаємо зміни в налаштуваннях (якщо змінили URL - відразу оновлюємо)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.sheetsUrl) {
    updateCache();
  }
  if (changes.servicesCsvUrl || (changes.enableServiceValidation && changes.enableServiceValidation.newValue === true)) {
    updateServicesCache();
  }
});

// Запит на примусове оновлення зі сторінки параметрів
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.action === 'refreshServicesCache') {
    updateServicesCache().then(sendResponse);
    return true;
  }
});