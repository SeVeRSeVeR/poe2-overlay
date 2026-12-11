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
// Окно focusable:false, поэтому на время открытия панели включаем фокус (IPC в main).
function openImport() {
  importPanel.hidden = false;
  document.addEventListener('keydown', onPanelKeydown);
  // Включение фокуса окна — асинхронный IPC; каретку в поле ставим после его завершения.
  window.api.setFocusable(true).then(() => {
    requestAnimationFrame(() => codeInput.focus());
  });
}

function closeImport() {
  importPanel.hidden = true;
  document.removeEventListener('keydown', onPanelKeydown);
  window.api.setFocusable(false);
  codeInput.blur();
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

  return { keys, cls, warnings };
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

importBtn.addEventListener('click', openImport);
closeBtn.addEventListener('click', closeImport);
applyBtn.addEventListener('click', applyBuild);
clearBtn.addEventListener('click', clearBuild);
resetPlanBtn.addEventListener('click', resetPlan);

async function main() {
  const [loadedTree, loadedGlossary] = await Promise.all([
    window.api.loadTree(),
    window.api.loadGlossary(),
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
  const model = buildRenderModel(tree);
  render = renderTree(svg, model, tooltip, glossary);
  showStatus(`Нодов: ${model.nodes.length}, связей: ${model.edges.length}`);
  setTimeout(() => { statusEl.hidden = true; }, 5000);
  applySavedBuild(); // план прошлого запуска — сразу при старте оверлея
}

// Индикатор режима click-through (управляется хоткеем в main-процессе).
window.api.onClickThroughStateChange(setModeIndicator);
window.api.onInit(({ hotkey, clickThrough, quitHotkey }) => {
  setModeIndicator(clickThrough);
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