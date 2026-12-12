import { buildRenderModel } from './tree-data.js';
import { renderTree } from './tree.js';
import { createTooltip } from './tooltip.js';
import { parseTreeCode } from './build-code.js';

const svg = document.getElementById('tree');
const tooltip = createTooltip(document.getElementById('tooltip'));
const statusEl = document.getElementById('status');
const modeEl = document.getElementById('mode-indicator');
const badgeBuildEl = document.getElementById('badge-build');
const importBtn = document.getElementById('open-import');
const importPanel = document.getElementById('import-panel');
const codeInput = document.getElementById('build-code');
const applyBtn = document.getElementById('apply-build');
const clearBtn = document.getElementById('clear-build');
const closeBtn = document.getElementById('close-panel');
const resetPlanBtn = document.getElementById('reset-plan');
const importStatusEl = document.getElementById('import-status');
const hintsOpenBtn = document.getElementById('open-hints');
const hintsPanel = document.getElementById('hints-panel');
const hintsSelect = document.getElementById('hints-class');
const recsListEl = document.getElementById('hints-recs');
const ascListEl = document.getElementById('hints-asc');
const resetHintsBtn = document.getElementById('reset-hints');
const closeHintsBtn = document.getElementById('close-hints');
const marketPanel = document.getElementById('market-panel');
const marketTitleEl = document.getElementById('market-title');
const marketMetaEl = document.getElementById('market-meta');
const marketModsEl = document.getElementById('market-mods');
const marketExtraEl = document.getElementById('market-extra');
const marketStatusEl = document.getElementById('market-status');
const marketResultsEl = document.getElementById('market-results');
const marketCopyBtn = document.getElementById('market-copy');
const marketTradeBtn = document.getElementById('market-trade');
const marketOpenBtn = document.getElementById('market-open');
const marketCloseBtn = document.getElementById('market-close');

// Последний успешно применённый код билда — применяется автоматически при старте оверлея.
const LAST_BUILD_KEY = 'poe2-overlay:lastBuildCode';

let tree = null;
let render = null;
let glossary = {};

function showStatus(text) {
  statusEl.textContent = text;
  statusEl.hidden = false;
}

function setModeIndicator(clickThrough) {
  modeEl.textContent = clickThrough ? 'CLICK-THROUGH' : 'INTERACTIVE';
  modeEl.classList.toggle('mode-through', clickThrough);
  modeEl.classList.toggle('mode-interactive', !clickThrough);
}

function setImportStatus(text, isError = false) {
  importStatusEl.textContent = text;
  importStatusEl.classList.toggle('error', isError);
}

// --- Панель импорта кода билда ---
// Окно focusable:false, поэтому на время открытия любой панели включаем фокус (IPC в main).
function syncPanelFocus() {
  const anyOpen = !importPanel.hidden || !hintsPanel.hidden || !marketPanel.hidden;
  return window.api.setFocusable(anyOpen);
}

function openImport() {
  importPanel.hidden = false;
  document.addEventListener('keydown', onPanelKeydown);
  // Включение фокуса окна — асинхронный IPC; каретку в поле ставим после его завершения.
  syncPanelFocus().then(() => {
    requestAnimationFrame(() => codeInput.focus());
  });
}

function closeImport() {
  importPanel.hidden = true;
  document.removeEventListener('keydown', onPanelKeydown);
  codeInput.blur();
  syncPanelFocus();
}

// Escape закрывает панель при фокусе на любой её части (слушатель на document).
function onPanelKeydown(e) {
  if (e.key === 'Escape') closeImport();
}

// Разбор кода + вычисление ключей подсветки и предупреждений. Бросает ошибку при некорректном коде.
function computeBuild(code) {
  const parsed = parseTreeCode(code, tree);

  const cls = tree.classes[parsed.classId - 1];
  const warnings = [];
  if (!cls) {
    warnings.push(
      `класс ${parsed.classId} не найден в дереве (ожидается 1..${tree.classes.length}) — старт класса не добавлен`,
    );
  }
  if (parsed.secondaryAscendClassId > 0) {
    warnings.push('второе восхождение не поддерживается');
  }

  const keys = new Set(parsed.keys);

  // Стартовые ноды класса и восхождения в коде не кодируются — добавляем их.
  if (cls) {
    const classStart = tree.nodes.find(
      (n) => n.type === 'classStart' && n.className === cls.name,
    );
    if (classStart) keys.add(classStart.key);
    if (parsed.ascendClassId >= 1 && parsed.ascendClassId <= cls.ascendancies.length) {
      const ascName = cls.ascendancies[parsed.ascendClassId - 1];
      const ascStart = tree.nodes.find(
        (n) => n.type === 'ascendancyStart' && n.className === cls.name && n.ascendancyName === ascName,
      );
      if (ascStart) keys.add(ascStart.key);
    }
  }

  if (parsed.unknownCount > 0) {
    warnings.push(
      `${parsed.unknownCount} нодов не найдено — проверьте версию дерева (ожидаем ${parsed.treeVersion}, поддерживается 1_0)`,
    );
  }

  return { keys, cls, warnings, classId: parsed.classId };
}

function showBuildBadge({ keys, cls }) {
  render.setHighlighted(keys);
  badgeBuildEl.textContent = `Билд: ${keys.size} нодов${cls ? ` (${cls.name})` : ''}`;
  badgeBuildEl.hidden = false;
}

// Кнопка «Применить» в панели импорта: применяет, показывает статус и запоминает код.
function applyBuild() {
  if (!tree || !render) return;
  const code = codeInput.value;
  let computed;
  try {
    computed = computeBuild(code);
  } catch (err) {
    setImportStatus(`Ошибка: ${err.message}`, true);
    return;
  }

  showBuildBadge(computed);
  autoSelectHintsClass(computed.classId);
  try {
    localStorage.setItem(LAST_BUILD_KEY, code.trim());
  } catch {
    // localStorage недоступен — автоприменение просто не сработает, не критично
  }

  if (computed.warnings.length) {
    setImportStatus(`Применено: ${computed.keys.size} нодов; ${computed.warnings.join('; ')}`, true);
  } else {
    setImportStatus(`Применено: ${computed.keys.size} нодов${computed.cls ? `, класс ${computed.cls.name}` : ''}`);
  }
}

// Автоприменение сохранённого кода при старте оверлея (без открытия панели).
// Битый или отсутствующий код молча игнорируется.
function applySavedBuild() {
  if (!tree || !render) return;
  let code;
  try {
    code = localStorage.getItem(LAST_BUILD_KEY);
  } catch {
    return;
  }
  if (!code || !code.trim()) return;
  let computed;
  try {
    computed = computeBuild(code);
  } catch {
    return;
  }
  showBuildBadge(computed);
  autoSelectHintsClass(computed.classId);
}

function clearBuild() {
  if (render) render.setHighlighted(new Set());
  badgeBuildEl.hidden = true;
  setImportStatus('Подсветка очищена');
}

// «Сбросить план» — убирает и подсветку, и сохранение (при следующем запуске план не применится).
function resetPlan() {
  try {
    localStorage.removeItem(LAST_BUILD_KEY);
  } catch {
    // localStorage недоступен — чистим только подсветку
  }
  if (render) render.setHighlighted(new Set());
  badgeBuildEl.hidden = true;
  setImportStatus('План сброшен — при следующем запуске подсветка не применится');
}

// --- Блок «Подсказки» ---
// Данные из data/node-hints.json (IPC hints:load в main-процессе).
// Нет данных или они битые — блок молча скрыт (hintsData === null), оверлей работает как раньше.
let hintsData = null;
// Состояние подсказок — независимый слой от плана билда:
// активная рекомендация и активное восхождение подсвечиваются отдельно от setHighlighted.
const hintsState = { selectedClassId: null, activeRecId: null, activeAscId: null };
const ASC_COLOR_COUNT = 3; // цветов восхождения: CSS-классы asc-0..asc-2

// Русская плюрализация для дистанции: 1 шаг, 2 шага, 5 шагов.
function stepsPlural(n) {
  const num = Number(n) || 0;
  const mod10 = num % 10;
  const mod100 = num % 100;
  let form;
  if (mod10 === 1 && mod100 !== 11) form = 'шаг';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) form = 'шага';
  else form = 'шагов';
  return `${num} ${form}`;
}

function validateHints(data) {
  if (!data || !Array.isArray(data.classes) || data.classes.length === 0) return false;
  return data.classes.every(
    (c) => c && Number.isInteger(c.classId) && typeof c.className === 'string' && Array.isArray(c.recommendations),
  );
}

function currentHintsClass() {
  if (!hintsData) return null;
  return hintsData.classes.find((c) => c.classId === hintsState.selectedClassId) || null;
}

function makeHintBadge(text, cls) {
  const el = document.createElement('span');
  el.className = `hint-badge ${cls}`;
  el.textContent = text;
  return el;
}

function renderRecommendations(cls) {
  recsListEl.textContent = '';
  if (!cls) return;
  for (const rec of cls.recommendations || []) {
    if (!rec || rec.nodeId == null || rec.nodeId === '') continue;
    const li = document.createElement('li');
    li.className = 'hint-rec';
    li.dataset.node = String(rec.nodeId);

    const top = document.createElement('div');
    top.className = 'hint-rec-top';
    const nameEl = document.createElement('span');
    nameEl.className = 'hint-rec-name';
    nameEl.textContent = rec.name || `нода ${rec.nodeId}`;
    top.appendChild(nameEl);
    if (rec.isNotable) top.appendChild(makeHintBadge('Notable', 'badge-notable'));
    if (rec.isKeystone) top.appendChild(makeHintBadge('Keystone', 'badge-keystone'));
    const distEl = document.createElement('span');
    distEl.className = 'hint-dist';
    distEl.textContent = stepsPlural(rec.distance);
    top.appendChild(distEl);
    li.appendChild(top);

    if (rec.reason) {
      const reasonEl = document.createElement('div');
      reasonEl.className = 'hint-reason';
      reasonEl.textContent = rec.reason;
      li.appendChild(reasonEl);
    }
    recsListEl.appendChild(li);
  }
}

function renderAscendancies(cls) {
  ascListEl.textContent = '';
  const entries = Object.entries(cls?.ascendancy || {});
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'hints-empty';
    empty.textContent = 'У этого класса нет восхождений';
    ascListEl.appendChild(empty);
    return;
  }
  entries.forEach(([ascId, asc], idx) => {
    const row = document.createElement('div');
    row.className = 'hint-asc-row';
    const dot = document.createElement('span');
    dot.className = `hint-asc-dot asc-dot-${idx % ASC_COLOR_COUNT}`;
    const nameEl = document.createElement('span');
    nameEl.className = 'hint-asc-name';
    nameEl.textContent = asc?.name || ascId;
    const btn = document.createElement('button');
    btn.className = 'hint-asc-btn';
    btn.dataset.asc = ascId;
    btn.textContent = 'порядок нод';
    row.append(dot, nameEl, btn);
    ascListEl.appendChild(row);
  });
}

function updateRecActiveUI() {
  for (const li of recsListEl.querySelectorAll('.hint-rec')) {
    li.classList.toggle('active', li.dataset.node === hintsState.activeRecId);
  }
}

function updateAscActiveUI(ascId) {
  for (const btn of ascListEl.querySelectorAll('.hint-asc-btn')) {
    const active = btn.dataset.asc === ascId;
    btn.classList.toggle('active', active);
    btn.textContent = active ? 'скрыть порядок' : 'порядок нод';
  }
}

// Выбор класса: подсказки предыдущего класса сбрасываются (подсветка обоих слоёв чистится).
function selectClass(classId) {
  hintsState.selectedClassId = classId;
  hintsState.activeRecId = null;
  hintsState.activeAscId = null;
  if (render) {
    render.setHinted(new Set());
    render.setAscendancy(new Set(), -1);
  }
  const cls = currentHintsClass();
  renderRecommendations(cls);
  renderAscendancies(cls);
}

// Автовыбор класса в подсказках при применении кода билда (classId совпадает с tree.json).
function autoSelectHintsClass(classId) {
  if (!hintsData) return;
  const cls = hintsData.classes.find((c) => c.classId === classId);
  if (!cls) return;
  hintsSelect.value = String(classId);
  selectClass(classId);
}

function onRecClick(e) {
  const li = e.target.closest('.hint-rec');
  if (!li || !render) return;
  const nodeId = li.dataset.node;
  if (!nodeId) return;
  if (hintsState.activeRecId === nodeId) {
    // Повторный клик по активной рекомендации — снимаем подсветку.
    hintsState.activeRecId = null;
    render.setHinted(new Set());
  } else {
    hintsState.activeRecId = nodeId;
    render.setHinted(new Set([nodeId]));
    render.focusOn(nodeId);
  }
  updateRecActiveUI();
}

function onAscClick(e) {
  const btn = e.target.closest('.hint-asc-btn');
  if (!btn || !render) return;
  const ascId = btn.dataset.asc;
  if (hintsState.activeAscId === ascId) {
    hintsState.activeAscId = null;
    render.setAscendancy(new Set(), -1);
    updateAscActiveUI(null);
    return;
  }
  const cls = currentHintsClass();
  const ascIds = Object.keys(cls?.ascendancy || {});
  const colorIndex = Math.max(0, ascIds.indexOf(ascId));
  const order = cls?.ascendancy?.[ascId]?.order || [];
  hintsState.activeAscId = ascId;
  render.setAscendancy(
    new Set(order.map((o) => String(o?.nodeId)).filter((id) => id && id !== 'undefined')),
    colorIndex,
  );
  updateAscActiveUI(ascId);
}

// «Сбросить подсказки» — чистит оба слоя подсказок; план билда не трогает.
function resetHints() {
  hintsState.activeRecId = null;
  hintsState.activeAscId = null;
  if (render) {
    render.setHinted(new Set());
    render.setAscendancy(new Set(), -1);
  }
  updateRecActiveUI();
  updateAscActiveUI(null);
}

function openHints() {
  hintsPanel.hidden = false;
  document.addEventListener('keydown', onHintsKeydown);
  syncPanelFocus().then(() => {
    requestAnimationFrame(() => hintsSelect.focus());
  });
}

function closeHints() {
  hintsPanel.hidden = true;
  document.removeEventListener('keydown', onHintsKeydown);
  hintsSelect.blur();
  syncPanelFocus();
}

function onHintsKeydown(e) {
  if (e.key === 'Escape') closeHints();
}

function initHints() {
  if (!hintsData) {
    hintsOpenBtn.hidden = true; // данные отсутствуют/битые — блок молча скрыт
    return;
  }
  for (const c of hintsData.classes) {
    const opt = document.createElement('option');
    opt.value = String(c.classId);
    opt.textContent = c.className;
    hintsSelect.appendChild(opt);
  }
  hintsSelect.value = String(hintsData.classes[0].classId);
  selectClass(hintsData.classes[0].classId);
  hintsOpenBtn.hidden = false;
}

// --- Панель маркета предмета (Ctrl+Alt+E, разбор в main-процессе: src/market-eval.js) ---
// Источник данных — буфер обмена (текст предмета PoE2); trade-поиск — official trade2 API.
let marketItem = null; // разобранный предмет (parseClipboard) или null в режиме подсказки
let marketTradeUrl = null; // URL последнего trade-поиска для кнопки «Open trade site»
let marketTradeSiteRoot = 'https://www.pathofexile.com/trade2/';
const UNIQUE_RARITIES = new Set(['unique', 'relic']);

function setMarketStatus(text, isError = false) {
  marketStatusEl.textContent = text;
  marketStatusEl.classList.toggle('error', isError);
}

function renderMarketHint(hint) {
  marketItem = null;
  marketTradeUrl = null;
  marketTitleEl.textContent = 'Маркет предмета';
  marketMetaEl.textContent = '';
  marketModsEl.textContent = '';
  marketExtraEl.textContent = '';
  marketResultsEl.textContent = '';
  marketResultsEl.hidden = true;
  setMarketStatus(hint || 'Буфер обмена не похож на предмет PoE2', true);
  marketTradeBtn.hidden = true;
  openMarketPanel();
}

function renderMarketItem(item) {
  marketItem = item;
  marketTradeUrl = null;
  marketTitleEl.textContent = item.name || 'Без имени';
  const metaParts = [];
  if (item.rarity) metaParts.push(item.rarity);
  if (item.baseType) metaParts.push(item.baseType);
  if (item.itemClass) metaParts.push(item.itemClass);
  if (item.itemLevel != null) metaParts.push(`Item Level ${item.itemLevel}`);
  if (item.quality != null) metaParts.push(`Quality +${item.quality}%`);
  if (item.corrupted) metaParts.push('Corrupted');
  marketMetaEl.textContent = metaParts.join(' · ');

  marketModsEl.textContent = '';
  for (const mod of item.mods) {
    const row = document.createElement('div');
    row.className = 'market-mod';
    const en = document.createElement('div');
    en.className = 'market-mod-en';
    en.textContent = mod.text;
    row.appendChild(en);
    if (mod.ru) {
      const ru = document.createElement('div');
      ru.className = 'market-mod-ru';
      ru.textContent = mod.ru;
      row.appendChild(ru);
    }
    marketModsEl.appendChild(row);
  }

  marketExtraEl.textContent = '';
  const extraParts = [];
  for (const req of item.requirements) extraParts.push(`${req.name}: ${req.value}`);
  if (item.sockets) extraParts.push(`Sockets: ${item.sockets}`);
  if (item.links) extraParts.push(`Links: ${item.links}`);
  if (extraParts.length) {
    const extraEl = document.createElement('div');
    extraEl.textContent = extraParts.join(' · ');
    marketExtraEl.appendChild(extraEl);
  }

  marketResultsEl.textContent = '';
  marketResultsEl.hidden = true;
  setMarketStatus('');
  marketTradeBtn.hidden = !UNIQUE_RARITIES.has((item.rarity || '').toLowerCase());
  openMarketPanel();
}

function openMarketPanel() {
  marketPanel.hidden = false;
  document.addEventListener('keydown', onMarketKeydown);
  syncPanelFocus();
}

function closeMarket() {
  marketPanel.hidden = true;
  marketItem = null;
  document.removeEventListener('keydown', onMarketKeydown);
  syncPanelFocus();
}

function onMarketKeydown(e) {
  if (e.key === 'Escape') closeMarket();
}

// Результат хоткея из main-процесса: либо разобранный предмет, либо подсказка.
function onMarketResult(result) {
  if (result && result.ok) renderMarketItem(result.item);
  else renderMarketHint(result && result.hint);
}

async function marketTradeSearch() {
  if (!marketItem || !marketItem.name) return;
  marketTradeBtn.disabled = true;
  setMarketStatus(`Поиск на trade site (${marketItem.name})...`);
  const result = await window.api.marketTradeSearch(marketItem.name);
  marketTradeBtn.disabled = false;
  if (result.error) {
    setMarketStatus(`Trade search: ${result.error}`, true);
    return;
  }
  marketTradeUrl = result.url || null;
  marketResultsEl.textContent = '';
  marketResultsEl.hidden = false;
  const totalEl = document.createElement('div');
  totalEl.className = 'market-results-total';
  totalEl.textContent = result.total
    ? `${result.total} листингов в лиге ${result.league} (показаны первые ${result.listings.length}):`
    : `Листинги не найдены в лиге ${result.league} — можно открыть сайт.`;
  marketResultsEl.appendChild(totalEl);
  for (const listing of result.listings) {
    const row = document.createElement('div');
    row.className = 'market-result-row';
    const price = listing.price != null ? `${listing.price} ${listing.currency}`.trim() : 'цена не указана';
    const details = [price, listing.seller, listing.ilvl != null ? `ilvl ${listing.ilvl}` : '']
      .filter(Boolean).join(' · ');
    row.textContent = details;
    marketResultsEl.appendChild(row);
  }
  setMarketStatus(result.total ? '' : 'Откройте сайт, чтобы подобрать похожие предметы.', !result.total);
}

marketCopyBtn.addEventListener('click', () => {
  if (marketItem) window.api.marketCopy(marketItem.raw);
});
marketTradeBtn.addEventListener('click', marketTradeSearch);
marketOpenBtn.addEventListener('click', () => {
  window.api.marketOpenTrade(marketTradeUrl || marketTradeSiteRoot);
});
marketCloseBtn.addEventListener('click', closeMarket);

importBtn.addEventListener('click', openImport);
closeBtn.addEventListener('click', closeImport);
applyBtn.addEventListener('click', applyBuild);
clearBtn.addEventListener('click', clearBuild);
resetPlanBtn.addEventListener('click', resetPlan);
hintsOpenBtn.addEventListener('click', openHints);
closeHintsBtn.addEventListener('click', closeHints);
resetHintsBtn.addEventListener('click', resetHints);
hintsSelect.addEventListener('change', () => selectClass(Number(hintsSelect.value)));
recsListEl.addEventListener('click', onRecClick);
ascListEl.addEventListener('click', onAscClick);

async function main() {
  const [loadedTree, loadedGlossary, loadedHints] = await Promise.all([
    window.api.loadTree(),
    window.api.loadGlossary(),
    window.api.loadHints(),
  ]);
  if (!loadedTree || loadedTree.error) {
    showStatus(loadedTree?.error || 'Не удалось загрузить data/tree.json');
    return;
  }
  tree = loadedTree;
  glossary = loadedGlossary && !loadedGlossary.error ? loadedGlossary : {};
  if (!loadedGlossary || loadedGlossary.error) {
    console.warn('Глоссарий не загружен (переводы будут отключены):', loadedGlossary?.error);
  }
  hintsData = validateHints(loadedHints) ? loadedHints : null;
  if (!hintsData) {
    console.warn('Подсказки отключены (блок скрыт):', loadedHints?.error || 'некорректные данные node-hints.json');
  }
  const model = buildRenderModel(tree);
  render = renderTree(svg, model, tooltip, glossary);
  showStatus(`Нодов: ${model.nodes.length}, связей: ${model.edges.length}`);
  setTimeout(() => { statusEl.hidden = true; }, 5000);
  initHints(); // до applySavedBuild: сохранённый код билда сразу выберет свой класс в подсказках
  applySavedBuild(); // план прошлого запуска — сразу при старте оверлея
}

// Индикатор режима click-through (управляется хоткеем в main-процессе).
window.api.onClickThroughStateChange(setModeIndicator);
window.api.onInit(({ hotkey, clickThrough, quitHotkey, marketHotkey, marketTradeSiteRoot: root }) => {
  setModeIndicator(clickThrough);
  if (root) marketTradeSiteRoot = root;
  const badgeMarketEl = document.getElementById('badge-market');
  if (!marketHotkey) {
    badgeMarketEl.textContent = 'маркет: хоткей не зарегистрирован';
    badgeMarketEl.classList.add('badge-warn');
  } else {
    const marketLabel = marketHotkey
      .split('+')
      .map((part) => (part === 'CommandOrControl' ? 'Ctrl' : part))
      .join('+');
    badgeMarketEl.textContent = `${marketLabel} — маркет предмета`;
  }
  window.api.onMarketItem(onMarketResult);
  const badgeHotkeyEl = document.getElementById('badge-hotkey');
  if (hotkey) {
    // 'CommandOrControl+Alt+O' -> 'Ctrl+Alt+O' (побайтово по сегментам, без двойного плюса)
    const label = hotkey
      .split('+')
      .map((part) => (part === 'CommandOrControl' ? 'Ctrl' : part))
      .join('+');
    badgeHotkeyEl.textContent = `${label} — click-through`;
  } else {
    badgeHotkeyEl.textContent = 'click-through: хоткей не зарегистрирован';
    badgeHotkeyEl.classList.add('badge-warn');
  }
  if (!quitHotkey) {
    document.getElementById('badge-quit').classList.add('badge-warn');
  }
});

main().catch((err) => showStatus(`Ошибка: ${err.message}`));