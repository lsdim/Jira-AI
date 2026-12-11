// extension/highlighter.js

// Регулярні вирази
const IP_REGEX = /(?<![a-zA-Z0-9])\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b/g;
// Регулярка для телефонів (UA: 050..., 380..., +380..., +38 (068)..., (068)..., 044...)
const PHONE_REGEX = /(?<![a-zA-Z0-9])(?:\+?38\s?)?(?:\(\s*0[3-9]\d\s*\)|0[3-9]\d)[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}\b/g;
// Регулярка для штрихкодів (13 цифр, R+12 цифр або міжнародний XX123456789YY)
const BARCODE_REGEX = /(?<![a-zA-Z0-9])(?:\d{13}|R\d{12}|[A-Z]{2}\d{9}[A-Z]{2})(?![a-zA-Z0-9])/g;
const LOGIN_REGEX = /(?:Користувач:|User:)\s*([a-zA-Z]+(?:\d*)?-[a-zA-Z]+)/i;
// Регулярка для імені ПК у форматі dd-ddddd-dddddd (без домену)
const PC_NAME_REGEX = /(?<![a-zA-Z0-9-])\b\d{2}-\d{5}-\d{6}\b(?![a-zA-Z0-9-])/g;

// Універсальна функція підсвітки
function processHighlights() {
  chrome.storage.local.get({
    enableIPHighlighting: true,
    enablePhoneHighlighting: true,
    enableBarcodeHighlighting: true,
    enableExtraHighlighting: true,
    enablePCHighlighting: true,
    enableCalling: false,
    callPrefix: 'callto:',
    enableTacticalRmm: true,
    tacticalRmmPrefix: 'https://50-tactical-rmm-a.ukrposhta.loc/c/'
  }, (items) => {
    const { enableIPHighlighting, enablePhoneHighlighting, enableBarcodeHighlighting, enableExtraHighlighting, enablePCHighlighting, enableCalling, callPrefix, enableTacticalRmm, tacticalRmmPrefix } = items;
    if (!Object.values(items).some(val => val === true)) return;
    const rmmBaseUrl = (tacticalRmmPrefix || 'https://50-tactical-rmm-a.ukrposhta.loc/c/').replace(/\/?$/, '/');

    const selectors = [
      { selector: '#description-val', type: 'all' },
      { selector: '#customfield_10616-val', type: 'ip' },
      { selector: '#customfield_10808-val', type: 'phone' },
      { selector: '#customfield_10833-val', type: 'barcode' },
      { selector: '#customfield_10630-val', type: 'extra' },
      { selector: '#customfield_10618-val', type: 'extra' },
      { selector: '#ad-info-content', type: 'all' }
    ];

    selectors.forEach(({ selector, type }) => {
      const el = document.querySelector(selector);
      if (!el) return;

      // Спеціальна обробка для поля логіна, якщо весь вміст — це логін
      if (enableExtraHighlighting && (selector === '#customfield_10630-val' || selector === '#customfield_10618-val') && !el.querySelector('.ai-text-highlight')) {
          const text = el.innerText.trim();
          if (text) el.innerHTML = `<span class="ai-text-highlight" title="Копіювати">${text}</span>`;
          return; // Вже обробили, більше нічого не треба
      }

      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
      let node;
      const nodesToProcess = [];
      while (node = walker.nextNode()) {
        if (!node.parentNode.closest('.ai-ip-highlight, .ai-phone-highlight, .ai-barcode-highlight, .ai-text-highlight')) {
          nodesToProcess.push(node);
        }
      }

      nodesToProcess.forEach(textNode => {
        let newHtml = textNode.nodeValue;
        
        if (enableExtraHighlighting && (type === 'all' || type === 'extra')) {
          newHtml = newHtml.replace(LOGIN_REGEX, (match, login) => 
            match.replace(login, `<span class="ai-text-highlight" title="Копіювати логін">${login}</span>`)
          );
        }

        [
          { regex: IP_REGEX, enabled: enableIPHighlighting, className: 'ai-ip-highlight', title: 'Копіювати IP', itemType: 'ip' },
          { regex: PHONE_REGEX, enabled: enablePhoneHighlighting, className: 'ai-phone-highlight', title: 'Копіювати телефон', itemType: 'phone' },
          { regex: BARCODE_REGEX, enabled: enableBarcodeHighlighting, className: 'ai-barcode-highlight', title: 'Копіювати ШК', itemType: 'barcode' },
          { regex: PC_NAME_REGEX, enabled: enablePCHighlighting, className: 'ai-text-highlight', title: "Клік — копіювати ім'я ПК | Подвійний клік — з @ukrposhta.loc", itemType: 'pc' }
        ].forEach(({ regex, enabled, className, title, itemType }) => {
          if (enabled && (type === 'all' || type === itemType)) {
            regex.lastIndex = 0;
            if (regex.test(newHtml)) {
              newHtml = newHtml.replace(regex, match => {
                const cleanPhone = match.replace(/[\s()-]/g, '').replace(/^380/, '+380');
                const callBtn = (itemType === 'phone' && enableCalling)
                  ? `<a href="${callPrefix}${cleanPhone}" class="ai-call-btn" title="Подзвонити">📞</a>`
                  : '';
                const rmmBtn = ((itemType === 'ip' || itemType === 'pc') && enableTacticalRmm)
                  ? `<a href="${rmmBaseUrl}${itemType === 'pc' ? `${match}.ukrposhta.loc` : match}" target="_blank" rel="noopener noreferrer" class="ai-rmm-btn" title="Підключитися через Tactical RMM">🖥️</a>`
                  : '';
                const extraAttr = itemType === 'pc' ? ` data-pc-name="${match}"` : '';
                return `<span class="${className}"${extraAttr} title="${title}">${match}</span>${callBtn}${rmmBtn}`;
              });
            }
          }
        });
        
        if (newHtml !== textNode.nodeValue) {
            const span = document.createElement('span');
            span.innerHTML = newHtml;
            textNode.parentNode.replaceChild(span, textNode);
        }
      });

      // Підсвітка жирного тексту та специфічних полів в ad-info-content
      if (enableExtraHighlighting && (type === 'all' || type === 'extra')) {
        // Жирний текст
       /* el.querySelectorAll('b, strong').forEach(boldEl => {
          const text = boldEl.innerText.trim();
          if (text.length >= 4 && text.length <= 25 && !boldEl.querySelector('.ai-text-highlight')) {
            boldEl.innerHTML = `<span class="ai-text-highlight" title="Копіювати">${text}</span>`;
          }
        });
		*/

        // Блок ad-info
        if (selector === '#ad-info-content') {
            const rows = el.querySelectorAll('tr');
            rows.forEach(row => {
                const label = row.cells[0]?.innerText.trim();
                const valueCell = row.cells[1];
                if (!valueCell || valueCell.querySelector('.ai-text-highlight')) return;
                
                const valueText = valueCell.innerText.trim();
                if (valueText === '-' || valueText === '') return;

                if (label === 'Login:' || label === "Індекс:") {
                    valueCell.innerHTML = `<span class="ai-text-highlight" title="Копіювати">${valueText}</span>`;
                }
            });
        }
      }
    });
  });
}

// Глобальний обробник кліку для копіювання
document.addEventListener('click', async (e) => {
  const target = e.target;
  // Запобігаємо спливанню, якщо це кнопка дзвінка або Tactical RMM
  if (target.closest('.ai-call-btn, .ai-rmm-btn')) {
    e.stopPropagation();
    return;
  }
  
  const isHighlight = target.matches('.ai-ip-highlight, .ai-phone-highlight, .ai-barcode-highlight, .ai-text-highlight');

  if (isHighlight) {
    const text = target.dataset.pcName || target.innerText.trim();
    try {
      await navigator.clipboard.writeText(text);
      clearTimeout(target._copyResetTimer);
      target.classList.remove('copied-domain');
      target.classList.add('copied');
      target._copyResetTimer = setTimeout(() => target.classList.remove('copied'), 2000);
    } catch (err) {
      console.error('Помилка копіювання:', err);
    }
  }
});

// Подвійний клік по імені ПК копіює <ім'я>@ukrposhta.loc і показує "@"
document.addEventListener('dblclick', async (e) => {
  const target = e.target.closest('.ai-text-highlight[data-pc-name]');
  if (!target) return;

  window.getSelection()?.removeAllRanges();
  const pcName = target.dataset.pcName;
  if (!pcName) return;

  try {
    await navigator.clipboard.writeText(`${pcName}@ukrposhta.loc`);
    clearTimeout(target._copyResetTimer);
    target.classList.remove('copied');
    target.classList.add('copied-domain');
    target._copyResetTimer = setTimeout(() => target.classList.remove('copied-domain'), 2000);
  } catch (err) {
    console.error('Помилка копіювання:', err);
  }
});
