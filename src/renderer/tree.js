// Отрисовка дерева в SVG: связи (линии по out), ноды (круги), пан (drag) и зум (колёсико к курсору).
// Трансформация корневого <g>: translate(tx, ty) scale(k).

import { tooltipHtml } from './tooltip.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_SCALE = 0.02;
const MAX_SCALE = 12;

export function renderTree(svg, model, tooltip, glossary = {}) {
  svg.innerHTML = '';
  const viewport = document.createElementNS(SVG_NS, 'g');
  svg.appendChild(viewport);

  const edgesGroup = document.createElementNS(SVG_NS, 'g');
  edgesGroup.setAttribute('class', 'edges');
  for (const e of model.edges) {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', e.x1);
    line.setAttribute('y1', e.y1);
    line.setAttribute('x2', e.x2);
    line.setAttribute('y2', e.y2);
    edgesGroup.appendChild(line);
  }
  viewport.appendChild(edgesGroup);

  const nodesGroup = document.createElementNS(SVG_NS, 'g');
  const circles = []; // для подсветки нодов билда
  for (const n of model.nodes) {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('cx', n.x);
    c.setAttribute('cy', n.y);
    c.setAttribute('r', n.r);
    c.setAttribute('fill', n.fill);
    c.setAttribute('class', `node node-${n.type}`);
    c.dataset.id = n.id;
    nodesGroup.appendChild(c);
    circles.push({ el: c, id: n.id, baseR: n.r });
  }
  viewport.appendChild(nodesGroup);

  // Слои подсветки: план билда (зелёный), рекомендованная нода (янтарный),
  // ноды восхождения (цвет по индексу, CSS-классы asc-0..asc-2).
  // Нод одновременно относится максимум к одному слою: приоритет план > рекомендация > восхождение.
  let buildKeys = new Set();
  let hintKeys = new Set();
  let ascKeys = new Set();
  let ascColorIndex = -1;

  function refreshCircles() {
    for (const c of circles) {
      const inBuild = buildKeys.has(c.id);
      const inHint = !inBuild && hintKeys.has(c.id);
      const inAsc = !inBuild && !inHint && ascKeys.has(c.id);
      c.el.classList.toggle('highlight', inBuild);
      c.el.classList.toggle('hinted', inHint);
      c.el.classList.toggle('asc-hl', inAsc);
      for (let i = 0; i < 3; i++) {
        c.el.classList.toggle(`asc-${i}`, inAsc && ascColorIndex === i);
      }
      const factor = inBuild ? 1.35 : inHint ? 1.25 : inAsc ? 1.15 : 1;
      c.el.setAttribute('r', c.baseR * factor);
    }
  }

  function setHighlighted(keys) {
    buildKeys = keys instanceof Set ? keys : new Set(keys);
    refreshCircles();
  }

  // Слой подсказок (рекомендованные ноды) — независим от слоя плана билда.
  function setHinted(keys) {
    hintKeys = keys instanceof Set ? keys : new Set(keys);
    refreshCircles();
  }

  // Слой восхождений: colorIndex (0..2) выбирает цвет обводки.
  function setAscendancy(keys, colorIndex = 0) {
    ascKeys = keys instanceof Set ? keys : new Set(keys);
    ascColorIndex = colorIndex;
    refreshCircles();
  }

  // --- пан и зум ---
  const view = { k: 1, tx: 0, ty: 0 };
  function applyTransform() {
    viewport.setAttribute('transform', `translate(${view.tx} ${view.ty}) scale(${view.k})`);
  }

  function fitToViewport(padding = 40) {
    const w = svg.clientWidth || window.innerWidth;
    const h = svg.clientHeight || window.innerHeight;
    const { minX, minY, width, height } = model.bounds;
    if (!(width > 0) || !(height > 0)) return;
    const k = Math.min((w - padding * 2) / width, (h - padding * 2) / height);
    view.k = k;
    view.tx = (w - width * k) / 2 - minX * k;
    view.ty = (h - height * k) / 2 - minY * k;
    applyTransform();
  }

  // Центрирует нод в viewport; при сильном отдалении приближает до читаемого масштаба.
  function focusOn(id) {
    const n = model.byId.get(String(id));
    if (!n) return false;
    if (view.k < 1) view.k = 1;
    const w = svg.clientWidth || window.innerWidth;
    const h = svg.clientHeight || window.innerHeight;
    view.tx = w / 2 - n.x * view.k;
    view.ty = h / 2 - n.y * view.k;
    applyTransform();
    return true;
  }

  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('dragging');
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view.tx = drag.tx + (e.clientX - drag.x);
    view.ty = drag.ty + (e.clientY - drag.y);
    applyTransform();
  });
  function endDrag(e) {
    if (!drag) return;
    drag = null;
    svg.classList.remove('dragging');
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
  }
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = Math.exp(-e.deltaY * 0.0015);
    const k = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.k * factor));
    const real = k / view.k;
    view.tx = mx - (mx - view.tx) * real;
    view.ty = my - (my - view.ty) * real;
    view.k = k;
    applyTransform();
  }, { passive: false });

  // --- тултипы: делегирование по кругам ---
  let hovered = null;
  svg.addEventListener('pointerover', (e) => {
    const circle = e.target.closest?.('circle.node');
    if (!circle) return;
    const node = model.byId.get(circle.dataset.id)?.ref;
    if (!node) return;
    hovered = circle;
    circle.classList.add('hover');
    tooltip.show(tooltipHtml(node, glossary), e.clientX, e.clientY);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!hovered) return;
    const node = model.byId.get(hovered.dataset.id)?.ref;
    if (node) tooltip.show(tooltipHtml(node, glossary), e.clientX, e.clientY);
  });
  svg.addEventListener('pointerout', (e) => {
    // Проверяем именно e.target: при быстром переходе между нодами pointerout может
    // прийти для другой ноды, чем текущая залипшая.
    const target = e.target.closest?.('circle.node');
    if (!target || target !== hovered) return;
    target.classList.remove('hover');
    hovered = null;
    tooltip.hide();
  });

  fitToViewport();

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitToViewport, 150);
  });
  return { fitToViewport, view, setHighlighted, setHinted, setAscendancy, focusOn };
}