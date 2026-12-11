// Тултип у курсора: position:fixed, pointer-events:none (см. styles.css).
// С опциональным глоссарием: под EN-именем и EN-строками stats показывается русский перевод,
// ключевые слова в RU-строках подсвечиваются span-ом (glossary.keywords: EN -> RU).

const OFFSET = 14;

export function createTooltip(el) {
  function show(html, clientX, clientY) {
    el.innerHTML = html;
    el.hidden = false;
    // позиционируем и прижимаем к границам окна
    const rect = el.getBoundingClientRect();
    let x = clientX + OFFSET;
    let y = clientY + OFFSET;
    if (x + rect.width > window.innerWidth - 8) x = clientX - rect.width - OFFSET;
    if (y + rect.height > window.innerHeight - 8) y = clientY - rect.height - OFFSET;
    el.style.left = `${Math.max(8, x)}px`;
    el.style.top = `${Math.max(8, y)}px`;
  }

  function hide() {
    el.hidden = true;
  }

  return { show, hide };
}

const TYPE_LABELS = {
  normal: 'обычный нод',
  notable: 'notable',
  keystone: 'keystone',
  mastery: 'mastery',
  jewelSocket: 'гнездо самоцвета',
  classStart: 'старт класса',
  ascendancyStart: 'старт восхождения',
  image: 'декорация',
};

export function tooltipHtml(node, glossary = {}) {
  const gNodes = glossary.nodes || {};
  const gStats = glossary.stats || {};
  const gKeywords = glossary.keywords || {};

  const parts = [];
  parts.push(`<div class="tt-name">${escapeHtml(node.name || '(без имени)')}</div>`);
  const ruName = node.name ? gNodes[node.name] : undefined;
  if (ruName) parts.push(`<div class="tt-name-ru">${escapeHtml(ruName)}</div>`);

  const meta = [];
  meta.push(TYPE_LABELS[node.type] || node.type);
  if (node.className) meta.push(node.className);
  if (node.ascendancyName) meta.push(node.ascendancyName);
  parts.push(`<div class="tt-meta">${escapeHtml(meta.join(' · '))}</div>`);

  if (node.stats && node.stats.length) {
    const items = node.stats.map((s) => {
      const ru = gStats[s];
      const ruHtml = ru ? `<div class="tt-stat-ru">${highlightKeywords(ru, gKeywords)}</div>` : '';
      return `<li>${escapeHtml(s)}${ruHtml}</li>`;
    });
    parts.push(`<ul class="tt-stats">${items.join('')}</ul>`);
  }
  if (node.grantedSkillName) {
    parts.push(`<div class="tt-skill">Грантирует скилл: ${escapeHtml(node.grantedSkillName)}</div>`);
  }
  if (node.flavourText) {
    parts.push(`<div class="tt-flavour">${escapeHtml(node.flavourText)}</div>`);
  }
  return parts.join('');
}

// Подсветка русских терминов ключевых слов в уже экранированной RU-строке.
// Термины дедуплицируются (разные EN-ключи могут маппиться в один RU-термин),
// замены идут от длинных к коротким, чтобы короткий не ломал длинный.
function highlightKeywords(text, keywords) {
  let html = escapeHtml(text);
  const uniqueTerms = new Set(Object.values(keywords));
  const matches = [];
  for (const ruTerm of uniqueTerms) {
    if (ruTerm && text.includes(ruTerm)) matches.push(ruTerm);
  }
  matches.sort((a, b) => b.length - a.length);
  for (const term of matches) {
    const esc = escapeHtml(term);
    html = html.replaceAll(esc, `<span class="tt-kw">${esc}</span>`);
  }
  return html;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}