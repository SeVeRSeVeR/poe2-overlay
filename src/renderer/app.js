import { buildRenderModel } from './tree-data.js';
import { renderTree } from './tree.js';
import { createTooltip } from './tooltip.js';

const svg = document.getElementById('tree');
const tooltipEl = document.getElementById('tooltip');
const tooltip = createTooltip(tooltipEl);
const statusEl = document.getElementById('status');
const modeEl = document.getElementById('mode-indicator');

function showStatus(text) {
  statusEl.textContent = text;
  statusEl.hidden = false;
}

function setModeIndicator(clickThrough) {
  modeEl.textContent = clickThrough ? 'CLICK-THROUGH' : 'INTERACTIVE';
  modeEl.classList.toggle('mode-through', clickThrough);
  modeEl.classList.toggle('mode-interactive', !clickThrough);
}

async function main() {
  const tree = await window.api.loadTree();
  if (!tree || tree.error) {
    showStatus(tree?.error || 'Не удалось загрузить data/tree.json');
    return;
  }
  const model = buildRenderModel(tree);
  renderTree(svg, model, tooltip);
  showStatus(`Нодов: ${model.nodes.length}, связей: ${model.edges.length}`);
  setTimeout(() => { statusEl.hidden = true; }, 5000);
}

// Индикатор режима click-through (управляется хоткеем в main-процессе).
window.api.onClickThroughStateChange(setModeIndicator);
window.api.onInit(({ hotkey, clickThrough, quitHotkey }) => {
  setModeIndicator(clickThrough);
  if (hotkey) {
    document.getElementById('badge-hotkey').textContent =
      `${hotkey.replace('CommandOrControl', 'Ctrl').replace('Alt', 'Alt+')} — click-through`;
  }
  if (!quitHotkey) {
    document.getElementById('badge-quit').classList.add('badge-warn');
  }
});

main().catch((err) => showStatus(`Ошибка: ${err.message}`));