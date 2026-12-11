// Тултип у курсора: position:fixed, pointer-events:none (см. styles.css).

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

export function tooltipHtml(node) {
  const parts = [];
  parts.push(`<div class="tt-name">${escapeHtml(node.name || '(без имени)')}</div>`);
  const meta = [];
  meta.push(TYPE_LABELS[node.type] || node.type);
  if (node.className) meta.push(node.className);
  if (node.ascendancyName) meta.push(node.ascendancyName);
  parts.push(`<div class="tt-meta">${escapeHtml(meta.join(' · '))}</div>`);
  if (node.stats && node.stats.length) {
    parts.push(`<ul class="tt-stats">${node.stats.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`);
  }
  if (node.grantedSkillName) {
    parts.push(`<div class="tt-skill">Грантирует скилл: ${escapeHtml(node.grantedSkillName)}</div>`);
  }
  if (node.flavourText) {
    parts.push(`<div class="tt-flavour">${escapeHtml(node.flavourText)}</div>`);
  }
  return parts.join('');
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}